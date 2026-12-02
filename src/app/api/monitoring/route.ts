import { NextResponse } from "next/server";

import { store } from "@/lib/store/memory";

export const runtime = "nodejs";

export type DriftEntry = {
  resourceId: string;
  type: string;
  change: "added" | "removed";
  region: string;
};

/**
 * Monitoring history. InfraCloud currently observes infrastructure through
 * scheduled-style read-only discovery snapshots. This endpoint returns that
 * history and the drift between consecutive snapshots. It is explicitly not
 * live telemetry — the response says so, and the UI labels it as history.
 */
export async function GET() {
  const accounts = store.listAccounts();
  const jobs = store.listJobs();

  const history = accounts.map((account) => {
    const snapshots = store.listSnapshots(account.id);
    const drift: DriftEntry[] = [];

    for (let index = 1; index < snapshots.length; index += 1) {
      const previous = snapshots[index - 1];
      const current = snapshots[index];
      const previousIds = new Set(previous.resources.map((r) => r.id));
      const currentIds = new Set(current.resources.map((r) => r.id));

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
    }

    const latest = snapshots[snapshots.length - 1];
    const previous = snapshots[snapshots.length - 2];

    return {
      accountId: account.id,
      accountLabel: account.label,
      snapshotCount: snapshots.length,
      latestScan: latest?.scannedAt ?? null,
      resourceCount: latest?.resources.length ?? 0,
      previousResourceCount: previous?.resources.length ?? null,
      drift,
    };
  });

  return NextResponse.json({
    mode: "snapshot-history",
    liveMonitoring: false,
    notice:
      "This module reports historical discovery snapshots. Continuous live monitoring is not implemented yet, so nothing here should be read as a real-time health signal.",
    history,
    jobs: jobs.map((job) => ({
      id: job.id,
      accountId: job.accountId,
      status: job.status,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
      resourceCount: job.resourceCount,
      regions: job.regions,
    })),
  });
}
