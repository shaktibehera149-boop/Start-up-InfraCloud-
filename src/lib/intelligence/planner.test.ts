import { describe, expect, it } from "vitest";

import { buildMigrationPlan } from "@/lib/intelligence/planner";
import type { DiscoveredResource } from "@/lib/aws/types";

const discoveredAt = "2026-01-01T00:00:00.000Z";

function resource(
  id: string,
  type: DiscoveredResource["type"],
  attributes: Record<string, unknown>,
): DiscoveredResource {
  return {
    id,
    provider: "aws",
    service: type.split(".")[0],
    type,
    region: "us-east-1",
    name: id,
    attributes,
    discoveredAt,
  };
}

describe("buildMigrationPlan", () => {
  it("produces ordered phases and keeps the source intact until decommission", () => {
    const plan = buildMigrationPlan({
      resources: [
        resource("i-web", "ec2.instance", { instanceType: "t3.small" }),
        resource("db-orders", "rds.instance", {
          engine: "postgres",
          multiAz: true,
          allocatedStorageGiB: 100,
        }),
        resource("vol-data", "ec2.volume", { sizeGiB: 200, volumeType: "gp3" }),
      ],
      relations: [],
    });

    expect(plan.phases.length).toBeGreaterThanOrEqual(5);
    expect(plan.phases[0].id).toBe("phase-0");
    expect(plan.phases[plan.phases.length - 1].id).toBe("phase-4");

    const databasePhase = plan.phases.find((phase) =>
      phase.id === "phase-3",
    );
    expect(databasePhase?.affectedWorkloadIds.length).toBeGreaterThan(0);
    expect(databasePhase?.downtimeNote.toLowerCase()).toContain("downtime");
    expect(databasePhase?.rollback).toContain("backup");

    expect(plan.dataTransfer.totalGiB).toBe(200);
    expect(plan.strategySummary.replatform).toBeGreaterThan(0);
  });

  it("states that application dependencies are unknown", () => {
    const plan = buildMigrationPlan({ resources: [], relations: [] });
    expect(plan.dependencies.note).toContain("unknown");
    expect(plan.openQuestions.length).toBeGreaterThan(0);
  });
});
