import type { DiscoveredResource } from "@/lib/aws/types";
import type { RiskReport } from "@/lib/intelligence/risks";
import type { ReadinessResult } from "@/lib/intelligence/readiness";
import type { MigrationPlan } from "@/lib/intelligence/planner";
import type { CostEstimate } from "@/lib/cost/estimator";

export type GroundingContext = {
  accountLabel: string;
  accountId?: string;
  regions: string[];
  generatedAt: string;
  scannedAt?: string;
  resourceCounts: Record<string, number>;
  totalResources: number;
  instances: {
    id: string;
    region: string;
    type: string;
    state?: string;
    az?: string;
    publicIp?: string;
    sgCount: number;
  }[];
  volumes: { id: string; region: string; sizeGiB: number; type: string; encrypted: boolean }[];
  databases: {
    id: string;
    region: string;
    engine: string;
    version: string;
    instanceClass: string;
    storageGiB: number;
    multiAz: boolean;
    publiclyAccessible: boolean;
  }[];
  buckets: { name: string; region: string }[];
  openSecurityGroups: { id: string; name: string; region: string }[];
  readiness: ReadinessResult | null;
  risks: RiskReport | null;
  plan: MigrationPlan | null;
  cost: CostEstimate | null;
  /** Facts the platform genuinely does not have. */
  knownGaps: string[];
};

export function buildGroundingContext(input: {
  accountLabel: string;
  accountId?: string;
  resources: DiscoveredResource[];
  scannedAt?: string;
  readiness: ReadinessResult | null;
  risks: RiskReport | null;
  plan: MigrationPlan | null;
  cost: CostEstimate | null;
}): GroundingContext {
  const { resources } = input;

  const resourceCounts: Record<string, number> = {};
  for (const resource of resources) {
    resourceCounts[resource.type] = (resourceCounts[resource.type] ?? 0) + 1;
  }

  const instances = resources
    .filter((r) => r.type === "ec2.instance")
    .map((r) => {
      const attrs = r.attributes as Record<string, unknown>;
      return {
        id: r.id,
        region: r.region,
        type: String(attrs.instanceType ?? "unknown"),
        state: r.state,
        az: attrs.availabilityZone ? String(attrs.availabilityZone) : undefined,
        publicIp: attrs.publicIp ? String(attrs.publicIp) : undefined,
        sgCount: ((attrs.securityGroupIds as string[] | undefined) ?? []).length,
      };
    });

  const volumes = resources
    .filter((r) => r.type === "ec2.volume")
    .map((r) => {
      const attrs = r.attributes as Record<string, unknown>;
      return {
        id: r.id,
        region: r.region,
        sizeGiB: Number(attrs.sizeGiB ?? 0),
        type: String(attrs.volumeType ?? "unknown"),
        encrypted: attrs.encrypted === true,
      };
    });

  const databases = resources
    .filter((r) => r.type === "rds.instance")
    .map((r) => {
      const attrs = r.attributes as Record<string, unknown>;
      return {
        id: r.id,
        region: r.region,
        engine: String(attrs.engine ?? "unknown"),
        version: String(attrs.engineVersion ?? "unknown"),
        instanceClass: String(attrs.instanceClass ?? "unknown"),
        storageGiB: Number(attrs.allocatedStorageGiB ?? 0),
        multiAz: attrs.multiAz === true,
        publiclyAccessible: attrs.publiclyAccessible === true,
      };
    });

  const buckets = resources
    .filter((r) => r.type === "s3.bucket")
    .map((r) => ({ name: r.name, region: r.region }));

  const openSecurityGroups = resources
    .filter((r) => r.type === "ec2.security-group")
    .filter((r) => {
      const rules = (r.attributes as Record<string, unknown>).ingressRules as
        | { sources?: string[] }[]
        | undefined;
      return (rules ?? []).some((rule) =>
        (rule.sources ?? []).some((s) => s === "0.0.0.0/0" || s === "::/0"),
      );
    })
    .map((r) => ({ id: r.id, name: r.name, region: r.region }));

  return {
    accountLabel: input.accountLabel,
    accountId: input.accountId,
    regions: [...new Set(resources.map((r) => r.region))].sort(),
    generatedAt: new Date().toISOString(),
    scannedAt: input.scannedAt,
    resourceCounts,
    totalResources: resources.length,
    instances,
    volumes,
    databases,
    buckets,
    openSecurityGroups,
    readiness: input.readiness,
    risks: input.risks,
    plan: input.plan,
    cost: input.cost,
    knownGaps: [
      "CPU, memory, network and IOPS utilisation (no CloudWatch metrics are collected)",
      "Application-level service dependencies and traffic flows",
      "Billing history, savings plan coverage and actual spend",
      "Backup schedules, retention policy and restore-test results",
      "Object storage size behind each S3 bucket",
    ],
  };
}

/**
 * Renders the grounding context as a compact, factual prompt payload.
 * Only observed values are included — there are no placeholders for unknown
 * data, because the advisor must not be able to hallucinate them.
 */
export function contextToPrompt(context: GroundingContext): string {
  const lines: string[] = [];
  lines.push(
    `Account: ${context.accountLabel}${context.accountId ? ` (${context.accountId})` : ""}`,
  );
  lines.push(`Regions: ${context.regions.join(", ") || "none"}`);
  lines.push(`Discovery scan: ${context.scannedAt ?? "not available"}`);
  lines.push(`Total discovered resources: ${context.totalResources}`);
  lines.push(
    `Resource counts: ${Object.entries(context.resourceCounts)
      .map(([type, count]) => `${type}=${count}`)
      .join(", ")}`,
  );

  if (context.instances.length > 0) {
    lines.push("EC2 instances:");
    for (const instance of context.instances) {
      lines.push(
        `  - ${instance.id} (${instance.region}) type=${instance.type} state=${instance.state ?? "unknown"} az=${instance.az ?? "unknown"} publicIp=${instance.publicIp ?? "none"} securityGroups=${instance.sgCount}`,
      );
    }
  }

  if (context.volumes.length > 0) {
    lines.push("EBS volumes:");
    for (const volume of context.volumes) {
      lines.push(
        `  - ${volume.id} (${volume.region}) ${volume.sizeGiB}GiB ${volume.type} encrypted=${volume.encrypted}`,
      );
    }
  }

  if (context.databases.length > 0) {
    lines.push("RDS instances:");
    for (const database of context.databases) {
      lines.push(
        `  - ${database.id} (${database.region}) ${database.engine} ${database.version} class=${database.instanceClass} storage=${database.storageGiB}GiB multiAz=${database.multiAz} public=${database.publiclyAccessible}`,
      );
    }
  }

  if (context.buckets.length > 0) {
    lines.push(
      `S3 buckets: ${context.buckets.map((bucket) => `${bucket.name} (${bucket.region})`).join(", ")}`,
    );
  }

  if (context.openSecurityGroups.length > 0) {
    lines.push(
      `Security groups open to the internet: ${context.openSecurityGroups
        .map((group) => `${group.id} (${group.name}, ${group.region})`)
        .join(", ")}`,
    );
  }

  if (context.readiness) {
    lines.push(
      `Migration readiness: ${context.readiness.score}/100 (${context.readiness.band})`,
    );
    for (const factor of context.readiness.factors) {
      lines.push(`  factor: ${factor.name} (-${factor.impact}) ${factor.reason}`);
    }
  }

  if (context.risks) {
    for (const risk of context.risks.risks) {
      lines.push(
        `  risk [${risk.severity}] ${risk.name} affecting ${risk.affectedResourceIds.join(", ") || "n/a"}`,
      );
    }
  }

  if (context.cost) {
    lines.push(
      `Estimated monthly list cost: ${context.cost.currency} ${context.cost.monthlyUsd.toFixed(2)}`,
    );
    for (const line of context.cost.lines) {
      lines.push(
        `  cost ${line.resourceId} ${line.component} ${line.region} ${line.monthlyUsd.toFixed(2)}/month (${line.pricingSource})`,
      );
    }
  }

  lines.push(
    "Information InfraCloud does NOT have (never state these as facts):",
  );
  for (const gap of context.knownGaps) {
    lines.push(`  - ${gap}`);
  }

  return lines.join("\n");
}
