import type { DiscoveredResource } from "@/lib/aws/types";
import { classifyWorkloads, type Workload } from "./workloads";

export type MigrationPhase = {
  id: string;
  name: string;
  objective: string;
  activities: string[];
  entryCriteria: string[];
  exitCriteria: string[];
  downtimeNote: string;
  rollback: string;
  affectedWorkloadIds: string[];
};

export type MigrationPlan = {
  phases: MigrationPhase[];
  strategySummary: Record<string, number>;
  totalWorkloads: number;
  dataTransfer: {
    totalGiB: number;
    largestVolumeGiB: number;
    note: string;
  };
  dependencies: {
    note: string;
    knownRelations: { sourceId: string; targetId: string; label: string }[];
  };
  assumptions: string[];
  openQuestions: string[];
};

const STRATEGY_ORDER = [
  "rehost",
  "replatform",
  "refactor",
  "repurchase",
  "retain",
  "retire",
];

/**
 * Builds a phased migration plan from discovered resources.
 *
 * Waves are ordered by blast radius: stateless compute first, then storage,
 * then stateful databases, because a database cutover is the hardest step to
 * reverse. Application-level dependencies are explicitly listed as unknown.
 */
export function buildMigrationPlan(input: {
  resources: DiscoveredResource[];
  relations: { sourceId: string; targetId: string; label: string; inferred: boolean }[];
}): MigrationPlan {
  const { resources, relations } = input;
  const workloads = classifyWorkloads(resources);

  const computeWorkloads = workloads.filter((workload) =>
    workload.category.includes("compute") ||
    ["Web tier", "Application tier", "Background processing", "Unclassified compute", "Management"].includes(
      workload.category,
    ),
  );
  const storageWorkloads = workloads.filter(
    (workload) => workload.category === "Object storage",
  );
  const databaseWorkloads = workloads.filter(
    (workload) => workload.category === "Managed database",
  );

  const computeIds = computeWorkloads.map((workload) => workload.id);
  const storageIds = storageWorkloads.map((workload) => workload.id);
  const databaseIds = databaseWorkloads.map((workload) => workload.id);

  const volumes = resources.filter((r) => r.type === "ec2.volume");
  const totalGiB = volumes.reduce(
    (acc, volume) => acc + Number((volume.attributes as Record<string, unknown>).sizeGiB ?? 0),
    0,
  );
  const largestVolumeGiB = volumes.reduce(
    (acc, volume) =>
      Math.max(acc, Number((volume.attributes as Record<string, unknown>).sizeGiB ?? 0)),
    0,
  );

  const strategySummary = workloads.reduce(
    (acc, workload) => {
      acc[workload.recommendedStrategy] = (acc[workload.recommendedStrategy] ?? 0) + 1;
      return acc;
    },
    {} as Record<string, number>,
  );
  for (const strategy of STRATEGY_ORDER) {
    strategySummary[strategy] = strategySummary[strategy] ?? 0;
  }

  const phases: MigrationPhase[] = [
    {
      id: "phase-0",
      name: "Phase 0 — Foundation and baseline",
      objective:
        "Prepare the target account, confirm permissions and capture a verified baseline of what will move.",
      activities: [
        "Create the target network layout (VPC, subnets, routing) mirroring the discovered topology.",
        "Apply least-privilege IAM roles for the application workloads in the target account.",
        "Re-run InfraCloud discovery against the target account once the baseline workload exists, to confirm parity.",
        "Agree the rollback owner and the communication channel for each subsequent phase.",
      ],
      entryCriteria: [
        "A verified source inventory exists (discovery completed with no denied scans).",
        "The target account and regions are agreed with the customer.",
      ],
      exitCriteria: [
        "Target network is reachable from the source network for the test window.",
        "Baseline cost and readiness report is attached to the migration record.",
      ],
      downtimeNote: "No downtime. This phase changes nothing in production.",
      rollback:
        "Delete the target scaffolding. The source account is untouched, so rollback is a no-op for production traffic.",
      affectedWorkloadIds: [],
    },
    {
      id: "phase-1",
      name: "Phase 1 — Stateless compute",
      objective:
        "Move the stateless application tier with a rehost first, keeping the existing shape while proving the network and pipeline.",
      activities: [
        "Recreate instances in the target with equivalent instance type and storage, matched to the discovered configuration.",
        "Copy data with a pre-seeded snapshot where the volume is large enough to justify it.",
        "Run the application against the target database endpoint in a test configuration before switching traffic.",
        "Shift traffic with a weighted target group and watch error rates during the cutover.",
      ],
      entryCriteria: [
        "Phase 0 exit criteria met.",
        "Target database endpoint reachable from the target compute (or a plan to migrate the database in Phase 3).",
      ],
      exitCriteria: [
        "Application serves traffic from the target with error rates and latency matching the baseline.",
        "One full business day of stable operation observed in the target.",
      ],
      downtimeNote:
        "Expected to be zero with weighted traffic shifting; a short drain window is required if the application holds sessions in memory.",
      rollback:
        "Shift the weighted routing back to the source instances. Because the source infrastructure is unchanged, rollback is immediate.",
      affectedWorkloadIds: computeIds,
    },
    {
      id: "phase-2",
      name: "Phase 2 — Object storage",
      objective: "Replicate bucket data and align bucket policies with the target account.",
      activities: [
        "Copy bucket contents to the target account, preserving versioning and lifecycle settings.",
        "Re-point application references from the source bucket to the target bucket.",
        "Verify checksum parity for a representative sample of objects.",
      ],
      entryCriteria: ["Phase 1 is stable or the storage copy runs in parallel."],
      exitCriteria: [
        "Sample verification passes.",
        "No application errors reference the source bucket during the observation window.",
      ],
      downtimeNote:
        "No downtime for reads that have been copied, provided the copy is a live sync rather than a one-shot transfer.",
      rollback:
        "Re-point the references back to the source bucket. Keep the source bucket read-only during the observation window.",
      affectedWorkloadIds: storageIds,
    },
    {
      id: "phase-3",
      name: "Phase 3 — Stateful databases",
      objective:
        "Move databases with the least possible data loss, using replication where the engine supports it and a dump/restore otherwise.",
      activities: [
        "Confirm engine and version parity between source and target before any data movement.",
        "For self-managed engines, rehearse dump/restore on a copy and measure the restore duration.",
        "For managed engines, enable the cross-region or cross-account replication path and measure replication lag.",
        "Take a verified backup immediately before the final sync and record its identifier.",
        "Perform the final sync, verify row counts and checksums, then switch the endpoint.",
      ],
      entryCriteria: [
        "A rehearsed restore has completed within the planned cutover window.",
        "A verified backup exists and the restore procedure has been tested.",
      ],
      exitCriteria: [
        "Row counts and checksum samples match between source and target.",
        "Application transactions succeed against the target database.",
        "No replication or lag errors remain open.",
      ],
      downtimeNote:
        "This is the only phase that normally requires downtime — a read-only window or short write freeze during the final sync. The size of the window follows directly from the discovered data volume.",
      rollback:
        "Restore the endpoint to the source database. The backup taken before the final sync is the recovery point if the target database is corrupt.",
      affectedWorkloadIds: databaseIds,
    },
    {
      id: "phase-4",
      name: "Phase 4 — Decommission and verification",
      objective:
        "Prove the target environment is the system of record, then retire the source footprint safely.",
      activities: [
        "Run the InfraCloud discovery against the source and target and compare the inventories for parity.",
        "Confirm no traffic reaches the source environment for a full observation period.",
        "Archive the source configuration and the migration evidence pack.",
        "Decommission source resources only after the agreed retention window and a final sign-off.",
      ],
      entryCriteria: [
        "All earlier phases exited successfully.",
        "The customer has accepted the parity report.",
      ],
      exitCriteria: [
        "No source resource serves customer traffic.",
        "The migration report is signed off and archived.",
      ],
      downtimeNote: "None.",
      rollback:
        "Decommissioned source resources cannot be restored instantly; the archived snapshot set is the fallback. Decommission happens only after the retention window closes.",
      affectedWorkloadIds: [],
    },
  ];

  return {
    phases,
    strategySummary,
    totalWorkloads: workloads.length,
    dataTransfer: {
      totalGiB,
      largestVolumeGiB,
      note:
        "Transfer volume is calculated from discovered EBS volume allocations only. Object storage size is not returned by ListBuckets and is not included in this figure.",
    },
    dependencies: {
      note:
        "Only infrastructure relationships returned by the AWS APIs are listed. Application-level dependencies between these resources are unknown and must be confirmed with the application owners.",
      knownRelations: relations.map((relation) => ({
        sourceId: relation.sourceId,
        targetId: relation.targetId,
        label: relation.label,
      })),
    },
    assumptions: [
      "Wave ordering is based on blast radius: stateless compute first, stateful databases last.",
      "Each phase keeps the source environment intact until the next phase has exited successfully.",
      "Traffic shifting is assumed to be possible; if the application cannot run in parallel, the plan requires a scheduled downtime window instead.",
      "The 730-hour monthly run-rate assumption used for cost estimation is unrelated to the transfer sizing above.",
    ],
    openQuestions: [
      "Which application components hold state in memory and cannot run in parallel?",
      "What is the real object-storage data volume behind each bucket?",
      "Are there scheduled batch jobs that must be paused during the database cutover?",
      "What is the contractual retention requirement for the source environment after decommission?",
    ],
  };
}

export type { Workload };
