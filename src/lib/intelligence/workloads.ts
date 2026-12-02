import type { DiscoveredResource } from "@/lib/aws/types";

export type MigrationStrategy =
  | "rehost"
  | "replatform"
  | "refactor"
  | "retain"
  | "retire"
  | "repurchase";

export type Workload = {
  id: string;
  name: string;
  category: string;
  memberResourceIds: string[];
  evidence: string[];
  recommendedStrategy: MigrationStrategy;
  strategyRationale: string;
  confidence: "low" | "medium";
};

const NAME_HINTS: { pattern: RegExp; category: string }[] = [
  { pattern: /web|http|nginx|alb|front[-_]?end/i, category: "Web tier" },
  { pattern: /api|app|svc|service/i, category: "Application tier" },
  { pattern: /db|database|mysql|postgres|mongo|redis/i, category: "Data tier" },
  { pattern: /worker|queue|batch|cron|consumer/i, category: "Background processing" },
  { pattern: /jump|bastion|admin/i, category: "Management" },
];

/**
 * Heuristic workload classification derived only from discovered fields
 * (resource name, instance type, engine, attached storage). Confidence is
 * explicitly reported because the platform has no application catalogue yet.
 */
export function classifyWorkloads(
  resources: DiscoveredResource[],
): Workload[] {
  const instances = resources.filter((r) => r.type === "ec2.instance");
  const databases = resources.filter((r) => r.type === "rds.instance");
  const buckets = resources.filter((r) => r.type === "s3.bucket");
  const workloads: Workload[] = [];

  for (const instance of instances) {
    const attrs = instance.attributes as Record<string, unknown>;
    const haystack = `${instance.name} ${instance.id}`;
    const hint = NAME_HINTS.find((entry) => entry.pattern.test(haystack));
    const category = hint?.category ?? "Unclassified compute";
    const members = [instance.id];
    const evidence = [
      `EC2 instance ${instance.id} (${String(attrs.instanceType ?? "unknown type")})`,
    ];

    const attachedVolumes = resources.filter((r) => {
      if (r.type !== "ec2.volume") return false;
      const volumeAttrs = r.attributes as Record<string, unknown>;
      return volumeAttrs.attachedInstanceId === instance.id;
    });
    for (const volume of attachedVolumes) {
      members.push(volume.id);
      const volumeAttrs = volume.attributes as Record<string, unknown>;
      evidence.push(
        `EBS volume ${volume.id} attached to the instance (${String(volumeAttrs.sizeGiB ?? "?")} GiB ${String(volumeAttrs.volumeType ?? "")})`,
      );
    }

    const strategy: MigrationStrategy =
      category === "Data tier" ? "replatform" : "rehost";
    const rationale =
      strategy === "replatform"
        ? "The instance name suggests a data workload; database platforms usually migrate better as a managed service (RDS/Aurora) than as a lifted server."
        : "The instance can be lifted into the target cloud with equivalent compute and storage, so a rehost keeps the first migration wave low risk.";

    workloads.push({
      id: `wl-${instance.id}`,
      name: instance.name,
      category,
      memberResourceIds: members,
      evidence,
      recommendedStrategy: strategy,
      strategyRationale: rationale,
      confidence: hint ? "medium" : "low",
    });
  }

  for (const database of databases) {
    const attrs = database.attributes as Record<string, unknown>;
    const engine = String(attrs.engine ?? "unknown");
    const managed = engine.includes("aurora") || engine.includes("neptune");
    workloads.push({
      id: `wl-${database.id}`,
      name: database.name,
      category: "Managed database",
      memberResourceIds: [database.id],
      evidence: [
        `RDS instance ${database.id} running ${engine} ${String(attrs.engineVersion ?? "")}`,
        `Storage ${String(attrs.allocatedStorageGiB ?? "?")} GiB (${String(attrs.storageType ?? "")})`,
        `Multi-AZ ${String(attrs.multiAz ?? "unknown")}`,
      ],
      recommendedStrategy: managed ? "rehost" : "replatform",
      strategyRationale: managed
        ? "The database already runs on a managed AWS service, so the target state keeps the same platform shape with a rehost."
        : "A self-managed engine is usually better migrated to the managed equivalent in the target cloud (replatform) for patching and failover.",
      confidence: "medium",
    });
  }

  for (const bucket of buckets) {
    workloads.push({
      id: `wl-${bucket.id}`,
      name: bucket.name,
      category: "Object storage",
      memberResourceIds: [bucket.id],
      evidence: [
        `S3 bucket ${bucket.id} in ${bucket.region}`,
        `Created ${String((bucket.attributes as Record<string, unknown>).creationDate ?? "unknown")}`,
      ],
      recommendedStrategy: "rehost",
      strategyRationale:
        "Object storage is migrated as a bucket copy and a policy review; it does not usually require application change.",
      confidence: "medium",
    });
  }

  return workloads;
}
