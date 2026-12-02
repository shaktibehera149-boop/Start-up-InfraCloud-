import type { DiscoveredResource, ServiceScanResult } from "@/lib/aws/types";

export type ReadinessFactor = {
  name: string;
  dimension: string;
  impact: number;
  weight: number;
  evidence: string[];
  reason: string;
};

export type ReadinessGap = {
  area: string;
  description: string;
  why: string;
};

export type ReadinessResult = {
  score: number;
  band: "low" | "medium" | "high";
  factors: ReadinessFactor[];
  gaps: ReadinessGap[];
  computedFrom: {
    resourceCount: number;
    regions: string[];
    scannedServices: string[];
    generatedAt: string;
  };
};

const FACTOR_WEIGHT = 100;

/**
 * Explainable migration readiness score.
 *
 * Every point deducted is attached to a named factor that lists the exact
 * discovered evidence that triggered it. Information that AWS does not expose
 * through the read-only discovery APIs (CPU/memory utilisation, application
 * dependencies, cost history) is reported as a gap instead of being guessed.
 */
export function computeReadiness(input: {
  resources: DiscoveredResource[];
  scans: ServiceScanResult[];
  requestedServices: string[];
  regions: string[];
}): ReadinessResult {
  const { resources, scans, requestedServices, regions } = input;
  const factors: ReadinessFactor[] = [];
  const gaps: ReadinessGap[] = [];

  const instances = resources.filter((r) => r.type === "ec2.instance");
  const volumes = resources.filter((r) => r.type === "ec2.volume");
  const databases = resources.filter((r) => r.type === "rds.instance");
  const groups = resources.filter((r) => r.type === "ec2.security-group");

  const failedScans = scans.filter((s) => s.status !== "ok" && s.status !== "skipped");
  if (failedScans.length > 0) {
    factors.push({
      name: "Incomplete inventory coverage",
      dimension: "Discovery",
      impact: Math.min(
        25,
        5 +
          failedScans.reduce(
            (acc, scan) => acc + (scan.status === "access_denied" ? 7 : 5),
            0,
          ),
      ),
      weight: FACTOR_WEIGHT,
      evidence: failedScans.map(
        (s) => `${s.service}/${s.region}: ${s.status} — ${s.message}`,
      ),
      reason:
        "Resources behind a denied or failed scan were not analysed, so the assessment is incomplete for those services and regions.",
    });
  }

  // Only tag-driven resource types can be judged "unlabelled": for EC2
  // instances and volumes the identifier is always the primary name.
  const untagged = resources.filter(
    (r) =>
      ["ec2.vpc", "ec2.subnet", "ec2.route-table"].includes(r.type) &&
      (!r.name || r.name === r.id),
  );
  if (untagged.length > 0) {
    factors.push({
      name: "Unlabelled resources",
      dimension: "Operability",
      impact: Math.min(12, untagged.length),
      weight: FACTOR_WEIGHT,
      evidence: untagged.slice(0, 8).map((r) => `${r.type} ${r.id}`),
      reason:
        "Resources without a Name tag are hard to map to business workloads during migration planning.",
    });
  }

  const publicInstances = instances.filter(
    (r) => (r.attributes as Record<string, unknown>).publicIp,
  );
  if (publicInstances.length > 0) {
    factors.push({
      name: "Public IP exposure",
      dimension: "Security",
      impact: Math.min(15, publicInstances.length * 3),
      weight: FACTOR_WEIGHT,
      evidence: publicInstances.map(
        (r) => `${r.id} (${(r.attributes as Record<string, unknown>).publicIp})`,
      ),
      reason:
        "Instances with a public address usually terminate public traffic directly and need a reviewed ingress path in the target architecture.",
    });
  }

  const openGroups = groups.filter((group) => {
    const rules = (group.attributes as Record<string, unknown>).ingressRules as
      | { sources?: string[] }[]
      | undefined;
    return (rules ?? []).some((rule) =>
      (rule.sources ?? []).some((s) => s === "0.0.0.0/0" || s === "::/0"),
    );
  });
  if (openGroups.length > 0) {
    factors.push({
      name: "Security groups open to the internet",
      dimension: "Security",
      impact: Math.min(18, openGroups.length * 4),
      weight: FACTOR_WEIGHT,
      evidence: openGroups.map((g) => `${g.id} (${g.name})`),
      reason:
        "Ingress rules open to 0.0.0.0/0 must be re-scoped during migration to avoid recreating an exposed perimeter.",
    });
  }

  const unencryptedVolumes = volumes.filter(
    (r) => (r.attributes as Record<string, unknown>).encrypted === false,
  );
  if (unencryptedVolumes.length > 0) {
    factors.push({
      name: "Unencrypted block storage",
      dimension: "Security",
      impact: Math.min(10, unencryptedVolumes.length * 2),
      weight: FACTOR_WEIGHT,
      evidence: unencryptedVolumes.map((v) => v.id),
      reason:
        "Unencrypted EBS volumes require a snapshot-and-encrypt path in the target state.",
    });
  }

  const singleAzDatabases = databases.filter(
    (r) => (r.attributes as Record<string, unknown>).multiAz === false,
  );
  if (singleAzDatabases.length > 0) {
    factors.push({
      name: "Single-AZ databases",
      dimension: "Availability",
      impact: Math.min(14, singleAzDatabases.length * 5),
      weight: FACTOR_WEIGHT,
      evidence: singleAzDatabases.map(
        (d) => `${d.id} (${(d.attributes as Record<string, unknown>).engine})`,
      ),
      reason:
        "Databases without Multi-AZ need a failover design and a longer cutover window in the target architecture.",
    });
  }

  const selfManaged = databases.filter((d) => {
    const engine = String((d.attributes as Record<string, unknown>).engine ?? "");
    return ["mysql", "postgres", "mariadb", "oracle-ee", "sqlserver-ee"].includes(engine);
  });
  if (selfManaged.length > 0) {
    factors.push({
      name: "Self-managed database engines",
      dimension: "Migration complexity",
      impact: Math.min(20, selfManaged.length * 7),
      weight: FACTOR_WEIGHT,
      evidence: selfManaged.map(
        (d) =>
          `${d.id} (${(d.attributes as Record<string, unknown>).engine} ${(d.attributes as Record<string, unknown>).engineVersion})`,
      ),
      reason:
        "Self-managed engines usually require dump/restore, version parity checks and a replication cutover rather than a snapshot copy.",
    });
  }

  const largeVolumes = volumes.filter(
    (r) => Number((r.attributes as Record<string, unknown>).sizeGiB ?? 0) >= 500,
  );
  if (largeVolumes.length > 0) {
    factors.push({
      name: "Large data volumes",
      dimension: "Transfer window",
      impact: Math.min(12, largeVolumes.length * 4),
      weight: FACTOR_WEIGHT,
      evidence: largeVolumes.map(
        (v) =>
          `${v.id} (${(v.attributes as Record<string, unknown>).sizeGiB} GiB, ${(v.attributes as Record<string, unknown>).volumeType})`,
      ),
      reason:
        "Volumes at or above 500 GiB need a pre-seeded snapshot or direct data transfer to keep the cutover window short.",
    });
  }

  gaps.push(
    {
      area: "Utilisation telemetry",
      description:
        "CPU, memory, network and disk I/O metrics are not collected by read-only discovery.",
      why: "Right-sizing and over-provisioning claims require CloudWatch metrics that InfraCloud does not read yet.",
    },
    {
      area: "Application dependencies",
      description:
        "No service map is derived; relationships shown are limited to AWS resource fields.",
      why: "Application-level coupling determines the safe migration wave and cannot be inferred from infrastructure APIs.",
    },
    {
      area: "Cost baseline",
      description: "Historical spend and discount coverage (Savings Plans, Reserved Instances) are not available.",
      why: "Existing-versus-projected cost comparison needs billing data, which is not part of read-only discovery.",
    },
  );

  if (requestedServices.length > 0 && scans.length < requestedServices.length) {
    gaps.push({
      area: "Service coverage",
      description: `Discovery covered ${scans.length} of ${requestedServices.length} requested service/region combinations.`,
      why: "Unscanned services may contain workloads that change the migration plan.",
    });
  }

  const totalImpact = factors.reduce((acc, f) => acc + f.impact, 0);
  const score = Math.max(0, Math.min(100, 100 - totalImpact));
  const band = score >= 75 ? "high" : score >= 50 ? "medium" : "low";

  return {
    score,
    band,
    factors,
    gaps,
    computedFrom: {
      resourceCount: resources.length,
      regions,
      scannedServices: [...new Set(scans.map((s) => s.service))],
      generatedAt: new Date().toISOString(),
    },
  };
}
