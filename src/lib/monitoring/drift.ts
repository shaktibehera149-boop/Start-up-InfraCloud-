import type { DiscoveredResource } from "@/lib/aws/types";

export type DriftEntry = {
  resourceId: string;
  type: string;
  change: "added" | "removed";
  region: string;
};

export type SnapshotLike = {
  resources: DiscoveredResource[];
};

/**
 * Compares two consecutive discovery snapshots and reports which resources
 * appeared or disappeared. Only identity is compared — no attribute value is
 * ever inferred as changed.
 */
export function computeDrift(
  previous: SnapshotLike,
  current: SnapshotLike,
): DriftEntry[] {
  const previousIds = new Set(previous.resources.map((r) => r.id));
  const currentIds = new Set(current.resources.map((r) => r.id));
  const drift: DriftEntry[] = [];

  for (const resource of current.resources) {
    if (!previousIds.has(resource.id)) {
      drift.push({
        resourceId: resource.id,
        type: resource.type,
        change: "added",
        region: resource.region,
      });
    }
  }

  for (const resource of previous.resources) {
    if (!currentIds.has(resource.id)) {
      drift.push({
        resourceId: resource.id,
        type: resource.type,
        change: "removed",
        region: resource.region,
      });
    }
  }

  return drift;
}
