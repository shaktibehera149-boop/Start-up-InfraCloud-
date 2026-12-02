import type { DiscoveredResource, ServiceScanResult } from "@/lib/aws/types";

export type RiskSeverity = "critical" | "high" | "medium" | "low" | "info";

export type Risk = {
  id: string;
  name: string;
  category:
    | "security"
    | "availability"
    | "migration-complexity"
    | "data-transfer"
    | "coverage";
  severity: RiskSeverity;
  affectedResourceIds: string[];
  affectedResourceCount: number;
  evidence: string[];
  businessImpact: string;
  mitigation: string;
};

export type RiskReport = {
  risks: Risk[];
  counts: Record<RiskSeverity, number>;
  coverageGaps: {
    area: string;
    description: string;
    why: string;
  }[];
  computedFrom: {
    resourceCount: number;
    scannedServices: string[];
    generatedAt: string;
  };
};

const SEVERITY_ORDER: RiskSeverity[] = [
  "critical",
  "high",
  "medium",
  "low",
  "info",
];

/**
 * Produces a risk register from discovered configuration only.
 *
 * Each risk names the exact resources and attributes that triggered it. When
 * the platform cannot see something that would matter (utilisation, billing
 * data, application topology) it is reported as a coverage gap instead of
 * being turned into a risk with an invented cause.
 */
export function computeRisks(input: {
  resources: DiscoveredResource[];
  scans: ServiceScanResult[];
  requestedServices: string[];
}): RiskReport {
  const { resources, scans, requestedServices } = input;
  const risks: Risk[] = [];

  const instances = resources.filter((r) => r.type === "ec2.instance");
  const volumes = resources.filter((r) => r.type === "ec2.volume");
  const databases = resources.filter((r) => r.type === "rds.instance");
  const groups = resources.filter((r) => r.type === "ec2.security-group");
  const buckets = resources.filter((r) => r.type === "s3.bucket");

  const publicInstances = instances.filter(
    (r) => (r.attributes as Record<string, unknown>).publicIp,
  );
  if (publicInstances.length > 0) {
    risks.push({
      id: "risk-public-ip",
      name: "Compute directly exposed to the internet",
      category: "security",
      severity: publicInstances.length >= 3 ? "high" : "medium",
      affectedResourceIds: publicInstances.map((r) => r.id),
      affectedResourceCount: publicInstances.length,
      evidence: publicInstances.map(
        (r) =>
          `${r.id} has public address ${String((r.attributes as Record<string, unknown>).publicIp)} in ${r.region}`,
      ),
      businessImpact:
        "Publicly reachable instances increase the attack surface and usually need a reverse proxy or load balancer in the target architecture.",
      mitigation:
        "Terminate public traffic on a load balancer or WAF layer in the target cloud and place the workload in private subnets.",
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
    risks.push({
      id: "risk-open-sg",
      name: "Security group allows unrestricted inbound traffic",
      category: "security",
      severity: "critical",
      affectedResourceIds: openGroups.map((g) => g.id),
      affectedResourceCount: openGroups.length,
      evidence: openGroups.map(
        (g) =>
          `${g.id} (${g.name}) in ${g.region} has an ingress rule open to 0.0.0.0/0 or ::/0`,
      ),
      businessImpact:
        "Migrating an internet-open rule as-is reproduces the exposure in the target account and usually fails the customer security review.",
      mitigation:
        "Scope ingress to the specific source ranges the workload actually requires and document the exception if a wide rule is needed.",
    });
  }

  const publicDatabases = databases.filter(
    (r) => (r.attributes as Record<string, unknown>).publiclyAccessible === true,
  );
  if (publicDatabases.length > 0) {
    risks.push({
      id: "risk-public-db",
      name: "Database is publicly accessible",
      category: "security",
      severity: "critical",
      affectedResourceIds: publicDatabases.map((r) => r.id),
      affectedResourceCount: publicDatabases.length,
      evidence: publicDatabases.map(
        (r) =>
          `${r.id} (${String((r.attributes as Record<string, unknown>).engine)}) reports publiclyAccessible=true`,
      ),
      businessImpact:
        "A publicly accessible database is a direct data-exposure path and blocks most compliance frameworks.",
      mitigation:
        "Move the database into private subnets and reach it only from the application tier through the security group chain.",
    });
  }

  const unencryptedVolumes = volumes.filter(
    (r) => (r.attributes as Record<string, unknown>).encrypted === false,
  );
  if (unencryptedVolumes.length > 0) {
    risks.push({
      id: "risk-unencrypted-volume",
      name: "Block storage is not encrypted at rest",
      category: "security",
      severity: "medium",
      affectedResourceIds: unencryptedVolumes.map((v) => v.id),
      affectedResourceCount: unencryptedVolumes.length,
      evidence: unencryptedVolumes.map(
        (v) => `${v.id} in ${v.region} reports encrypted=false`,
      ),
      businessImpact:
        "Unencrypted volumes complicate the target-state compliance posture and require a snapshot-and-encrypt path during migration.",
      mitigation:
        "Enable default EBS encryption in the target account and re-encrypt volumes through a snapshot copy.",
    });
  }

  const singleAzDatabases = databases.filter(
    (r) => (r.attributes as Record<string, unknown>).multiAz === false,
  );
  if (singleAzDatabases.length > 0) {
    risks.push({
      id: "risk-single-az-db",
      name: "Database runs without Multi-AZ failover",
      category: "availability",
      severity: "high",
      affectedResourceIds: singleAzDatabases.map((d) => d.id),
      affectedResourceCount: singleAzDatabases.length,
      evidence: singleAzDatabases.map(
        (d) =>
          `${d.id} (${String((d.attributes as Record<string, unknown>).engine)}) has multiAz=false`,
      ),
      businessImpact:
        "An AZ-level failure takes the workload offline during migration windows when there is no replica to fail over to.",
      mitigation:
        "Enable Multi-AZ in the target state and rehearse failover before the production cutover.",
    });
  }

  const singleAzInstances = instances.filter((r) => {
    const attrs = r.attributes as Record<string, unknown>;
    return (
      attrs.availabilityZone !== undefined &&
      (attrs.securityGroupIds as string[] | undefined)?.length === 0
    );
  });
  if (singleAzInstances.length > 0) {
    risks.push({
      id: "risk-ungrouped-instance",
      name: "Instance runs without a security group",
      category: "security",
      severity: "medium",
      affectedResourceIds: singleAzInstances.map((i) => i.id),
      affectedResourceCount: singleAzInstances.length,
      evidence: singleAzInstances.map(
        (i) => `${i.id} in ${i.region} reports no security group membership`,
      ),
      businessImpact:
        "An instance without security group membership inherits the default group rules, which are rarely reviewed.",
      mitigation:
        "Attach an explicit security group per workload in the target architecture.",
    });
  }

  const selfManaged = databases.filter((d) => {
    const engine = String((d.attributes as Record<string, unknown>).engine ?? "");
    return ["mysql", "postgres", "mariadb", "oracle-ee", "sqlserver-ee"].includes(engine);
  });
  if (selfManaged.length > 0) {
    risks.push({
      id: "risk-self-managed-db",
      name: "Self-managed database engine requires a migration project",
      category: "migration-complexity",
      severity: "high",
      affectedResourceIds: selfManaged.map((d) => d.id),
      affectedResourceCount: selfManaged.length,
      evidence: selfManaged.map(
        (d) =>
          `${d.id} runs ${String((d.attributes as Record<string, unknown>).engine)} ${String((d.attributes as Record<string, unknown>).engineVersion)}`,
      ),
      businessImpact:
        "Self-managed engines need version parity checks, dump and restore or replication cutover, and a longer validation cycle.",
      mitigation:
        "Plan a replatform to the managed equivalent, rehearse the cutover on a copy, and keep a rollback path until validation passes.",
    });
  }

  const largeVolumes = volumes.filter(
    (r) => Number((r.attributes as Record<string, unknown>).sizeGiB ?? 0) >= 500,
  );
  if (largeVolumes.length > 0) {
    const totalGiB = largeVolumes.reduce(
      (acc, v) => acc + Number((v.attributes as Record<string, unknown>).sizeGiB ?? 0),
      0,
    );
    risks.push({
      id: "risk-large-volume",
      name: "Large data volumes extend the transfer window",
      category: "data-transfer",
      severity: "medium",
      affectedResourceIds: largeVolumes.map((v) => v.id),
      affectedResourceCount: largeVolumes.length,
      evidence: largeVolumes.map(
        (v) =>
          `${v.id} is ${String((v.attributes as Record<string, unknown>).sizeGiB)} GiB (${String((v.attributes as Record<string, unknown>).volumeType)})`,
      ),
      businessImpact:
        `${totalGiB} GiB of data must cross the network before the final sync; without pre-seeding, the cutover window grows with the data set.`,
      mitigation:
        "Pre-seed the data with a snapshot copy, then perform a short final sync during the maintenance window.",
    });
  }

  const deniedScans = scans.filter((scan) => scan.status === "access_denied");
  if (deniedScans.length > 0) {
    risks.push({
      id: "risk-permission-gap",
      name: "Discovery could not read part of the account",
      category: "coverage",
      severity: "high",
      affectedResourceIds: [],
      affectedResourceCount: 0,
      evidence: deniedScans.map(
        (scan) => `${scan.service}/${scan.region}: ${scan.message}`,
      ),
      businessImpact:
        "Resources behind a denied scan are invisible to this assessment, so the migration plan may be incomplete.",
      mitigation:
        "Extend the read-only IAM policy for the denied services and re-run discovery before planning the migration.",
    });
  }

  const failedScans = scans.filter((scan) => scan.status === "failed");
  if (failedScans.length > 0) {
    risks.push({
      id: "risk-scan-failure",
      name: "A discovery scan failed",
      category: "coverage",
      severity: "medium",
      affectedResourceIds: [],
      affectedResourceCount: 0,
      evidence: failedScans.map(
        (scan) => `${scan.service}/${scan.region}: ${scan.message}`,
      ),
      businessImpact:
        "The inventory for the affected service and region is partial, so cost and risk figures exclude those resources.",
      mitigation:
        "Re-run discovery for the failed combination and confirm the service is enabled in that region.",
    });
  }

  const unsupportedScans = scans.filter((scan) => scan.status === "unsupported");
  if (unsupportedScans.length > 0) {
    risks.push({
      id: "risk-unsupported-service",
      name: "A requested service is not supported by the provider yet",
      category: "coverage",
      severity: "info",
      affectedResourceIds: [],
      affectedResourceCount: 0,
      evidence: unsupportedScans.map(
        (scan) => `${scan.service}/${scan.region}: ${scan.message}`,
      ),
      businessImpact:
        "Resources of that service type are not included in the inventory, the cost estimate or the risk register.",
      mitigation:
        "Implement the service in the discovery provider, or scope the assessment to the supported services explicitly.",
    });
  }

  if (buckets.length > 0) {
    const encryptedBuckets = buckets.filter((b) => {
      const attrs = b.attributes as Record<string, unknown>;
      return attrs.serverSideEncryption === "AES256" || attrs.serverSideEncryption === "aws:kms";
    });
    if (encryptedBuckets.length < buckets.length) {
      risks.push({
        id: "risk-bucket-encryption",
        name: "Bucket encryption could not be confirmed",
        category: "security",
        severity: "low",
        affectedResourceIds: buckets
          .filter((b) => !encryptedBuckets.includes(b))
          .map((b) => b.id),
        affectedResourceCount: buckets.length - encryptedBuckets.length,
        evidence: buckets
          .filter((b) => !encryptedBuckets.includes(b))
          .map(
            (b) =>
              `${b.id} in ${b.region} returned no server-side encryption attribute from the discovery call`,
          ),
        businessImpact:
          "Bucket-level encryption settings are not part of the ListBuckets response, so the compliance state of object storage is unconfirmed.",
        mitigation:
          "Call GetBucketEncryption per bucket in a later discovery stage to confirm the encryption posture.",
      });
    }
  }

  const counts = SEVERITY_ORDER.reduce(
    (acc, severity) => {
      acc[severity] = risks.filter((risk) => risk.severity === severity).length;
      return acc;
    },
    {} as Record<RiskSeverity, number>,
  );

  const coverageGaps = [
    {
      area: "Utilisation and saturation",
      description:
        "CPU, memory, network and IOPS metrics are not collected, so no capacity or over-provisioning risk can be assessed.",
      why: "Read-only discovery returns configuration, not telemetry. CloudWatch metric ingestion is a later stage.",
    },
    {
      area: "Application topology",
      description:
        "Service-to-service dependencies are unknown, so blast radius and migration wave ordering are based on infrastructure relationships only.",
      why: "Application dependencies are not exposed by any AWS infrastructure API.",
    },
    {
      area: "Billing and commitment coverage",
      description:
        "Savings Plans, reserved instance coverage and actual monthly spend are unknown, so cost-related risk is limited to list price.",
      why: "Billing data requires the Cost Explorer API and a separate permission scope.",
    },
    {
      area: "Backup and DR configuration",
      description:
        "Snapshot schedules, retention and recovery testing are not visible, so the resilience of stateful workloads is unverified.",
      why: "Backup configuration is not returned by the read-only APIs used so far.",
    },
  ];

  const missingCoverage = requestedServices.filter(
    (service) => !scans.some((scan) => scan.service === service),
  );
  if (missingCoverage.length > 0) {
    coverageGaps.push({
      area: "Service coverage",
      description: `No scan result exists for: ${missingCoverage.join(", ")}.`,
      why: "Those services were requested but were not scanned, so their resources are absent from every figure in this report.",
    });
  }

  return {
    risks: risks.sort(
      (a, b) =>
        SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity),
    ),
    counts,
    coverageGaps,
    computedFrom: {
      resourceCount: resources.length,
      scannedServices: [...new Set(scans.map((scan) => scan.service))],
      generatedAt: new Date().toISOString(),
    },
  };
}
