"use client";

import { useEffect, useState } from "react";
import { Activity, History, Loader2, Radio } from "lucide-react";

import { PageIntro } from "@/components/shell/topbar";
import { EmptyState, Notice, Panel, StatCard, StatusPill } from "@/components/infra/ui";

type DriftEntry = {
  resourceId: string;
  type: string;
  change: "added" | "removed";
  region: string;
};

type History = {
  accountId: string;
  accountLabel: string;
  snapshotCount: number;
  latestScan: string | null;
  resourceCount: number;
  previousResourceCount: number | null;
  drift: DriftEntry[];
};

type MonitoringData = {
  mode: string;
  liveMonitoring: boolean;
  notice: string;
  history: History[];
  jobs: {
    id: string;
    accountId: string;
    status: string;
    startedAt: string;
    finishedAt?: string;
    resourceCount: number;
    regions: string[];
  }[];
};

export default function MonitoringPage() {
  const [data, setData] = useState<MonitoringData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/monitoring")
      .then((res) => res.json())
      .then((payload) => {
        if (!cancelled) setData(payload);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const account = data?.history[0];

  return (
    <>
      <PageIntro
        title="Monitoring"
        description="Infrastructure change history from read-only discovery snapshots. Live health telemetry is a later stage and is clearly separated from what you see here."
      />

      {loading ? (
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading history…
        </div>
      ) : !data || data.history.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="No monitoring history yet"
          description="Each discovery run produces a snapshot. Two or more snapshots are needed before InfraCloud can show drift between them."
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Snapshots recorded"
              value={account?.snapshotCount ?? 0}
              hint="Historical discovery runs"
              icon={History}
              accent="blue"
            />
            <StatCard
              label="Latest resource count"
              value={account?.resourceCount ?? 0}
              icon={Activity}
              accent="purple"
            />
            <StatCard
              label="Changes since previous"
              value={account?.drift.length ?? 0}
              hint="Added or removed resources"
              icon={Radio}
              accent="cyan"
            />
            <StatCard
              label="Live monitoring"
              value="Not yet"
              hint="Requires a scheduled polling job"
              icon={Radio}
              accent="amber"
            />
          </div>

          <div className="mt-4">
            <Notice tone="warn" title="Snapshot history, not live telemetry">
              {data.notice}
            </Notice>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Panel
              title="Configuration drift"
              description="Difference between the two most recent discovery snapshots."
            >
              {!account || account.drift.length === 0 ? (
                <p className="text-[12.5px] text-muted-foreground">
                  {account?.snapshotCount && account.snapshotCount > 1
                    ? "No resource was added or removed between the two most recent snapshots."
                    : "Two snapshots are required before drift can be calculated. Run discovery again to create the second one."}
                </p>
              ) : (
                <ul className="space-y-2">
                  {account.drift.map((entry) => (
                    <li
                      key={`${entry.change}-${entry.resourceId}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-background/35 px-3 py-2"
                    >
                      <span className="font-mono text-[12px]">{entry.resourceId}</span>
                      <span className="flex items-center gap-2">
                        <span className="text-[11px] text-muted-foreground">
                          {entry.type} · {entry.region}
                        </span>
                        <StatusPill
                          status={entry.change === "added" ? "ok" : "warn"}
                          label={entry.change}
                        />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel
              title="Discovery run history"
              description="Every read-only scan recorded for this tenant."
            >
              <div className="max-h-[420px] overflow-auto scrollbar-thin">
                <table className="w-full text-left text-[12.5px]">
                  <thead className="sticky top-0 bg-card/95 text-[11px] uppercase tracking-wider text-muted-foreground backdrop-blur">
                    <tr>
                      <th className="py-2 pr-3">Started</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Regions</th>
                      <th className="py-2">Resources</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {data.jobs.map((job) => (
                      <tr key={job.id}>
                        <td className="py-2 pr-3 font-mono text-[11.5px] text-muted-foreground">
                          {new Date(job.startedAt).toLocaleString()}
                        </td>
                        <td className="py-2 pr-3">
                          <StatusPill
                            status={
                              job.status === "completed"
                                ? "ok"
                                : job.status === "failed"
                                  ? "error"
                                  : "info"
                            }
                            label={job.status}
                          />
                        </td>
                        <td className="py-2 pr-3">{job.regions.join(", ")}</td>
                        <td className="py-2 tabular-nums">{job.resourceCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
        </>
      )}
    </>
  );
}
