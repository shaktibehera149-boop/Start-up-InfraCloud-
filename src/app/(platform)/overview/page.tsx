import Link from "next/link";
import {
  Activity,
  Boxes,
  Database,
  HardDrive,
  Network,
  Plug,
  ScanSearch,
  ShieldAlert,
  Sparkles,
} from "lucide-react";

import { PageIntro } from "@/components/shell/topbar";
import { EmptyState, Notice, Panel, StatCard, StatusPill } from "@/components/infra/ui";
import { ResourceDistributionChart } from "@/components/infra/resource-distribution-chart";
import { buildOverview } from "@/lib/analytics/overview";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default function OverviewPage() {
  const data = buildOverview();
  const { totals } = data;

  const distribution = [
    { name: "EC2 instances", value: totals.ec2 },
    { name: "EBS volumes", value: totals.volumes },
    { name: "RDS databases", value: totals.databases },
    { name: "S3 buckets", value: totals.buckets },
    { name: "VPCs", value: totals.vpcs },
    { name: "Subnets", value: totals.subnets },
    { name: "Security groups", value: totals.securityGroups },
  ].filter((item) => item.value > 0);

  return (
    <>
      <PageIntro
        title="Infrastructure overview"
        description="Live figures below are calculated from the resources InfraCloud has actually discovered in your connected AWS accounts. Nothing here is simulated."
      >
        <Button asChild size="sm" variant="outline">
          <Link href="/discovery">
            <ScanSearch className="mr-1.5 h-4 w-4" />
            Run discovery
          </Link>
        </Button>
      </PageIntro>

      {totals.accounts === 0 ? (
        <div className="mb-6">
          <Notice tone="warn" title="No cloud account connected yet">
            The dashboard stays empty on purpose. Connect an AWS account with
            read-only credentials and run discovery to populate every metric on
            this page with real, discovered values.
          </Notice>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Connected accounts"
          value={`${totals.connectedAccounts}/${totals.accounts}`}
          hint="Verified AWS accounts in this tenant"
          icon={Plug}
          accent="blue"
        />
        <StatCard
          label="Discovered resources"
          value={totals.resources}
          hint="Across EC2, S3 and RDS"
          icon={Boxes}
          accent="purple"
        />
        <StatCard
          label="Migration readiness"
          value={data.readiness ? `${data.readiness.score}/100` : "—"}
          hint={
            data.readiness
              ? `${data.readiness.band} band · explainable score`
              : "Requires a discovery run"
          }
          icon={Sparkles}
          accent="cyan"
        />
        <StatCard
          label="High-risk resources"
          value={totals.highRisk}
          hint="Public exposure or internet-open rules"
          icon={ShieldAlert}
          accent="amber"
        />
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="EC2 instances" value={totals.ec2} icon={Activity} accent="blue" />
        <StatCard label="EBS volumes" value={totals.volumes} icon={HardDrive} accent="purple" />
        <StatCard label="RDS databases" value={totals.databases} icon={Database} accent="cyan" />
        <StatCard label="S3 buckets" value={totals.buckets} icon={Network} accent="emerald" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title="Resource distribution"
          description="Count of each discovered resource type in the latest discovery snapshot."
        >
          {distribution.length === 0 ? (
            <EmptyState
              icon={Boxes}
              title="No inventory yet"
              description="Run a read-only discovery job against a connected account to populate this chart."
            />
          ) : (
            <ResourceDistributionChart data={distribution} />
          )}
        </Panel>

        <Panel
          title="Account connection status"
          description="Identity verification results recorded for each account."
        >
          {data.accounts.length === 0 ? (
            <EmptyState
              icon={Plug}
              title="No accounts"
              description="Connect an AWS account to begin read-only discovery."
              action={
                <Button asChild size="sm">
                  <Link href="/accounts">Connect AWS account</Link>
                </Button>
              }
            />
          ) : (
            <ul className="space-y-3">
              {data.accounts.map((item) => (
                <li
                  key={item.account.id}
                  className="rounded-xl border border-border/60 bg-background/35 p-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium">
                        {item.account.label}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                        {item.account.accountId ?? "identity not verified"}
                      </div>
                    </div>
                    <StatusPill
                      status={
                        item.account.status === "connected"
                          ? "ok"
                          : item.account.status === "error"
                            ? "error"
                            : "idle"
                      }
                      label={item.account.status}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
                    <span className="rounded-md border border-border/60 px-1.5 py-0.5">
                      {item.account.regions.join(", ")}
                    </span>
                    <span className="rounded-md border border-border/60 px-1.5 py-0.5">
                      {item.account.services.join(", ").toUpperCase()}
                    </span>
                    <span className="rounded-md border border-border/60 px-1.5 py-0.5">
                      {item.resourceCount} resources
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title="Discovery activity"
          description="Most recent read-only discovery jobs for this tenant."
        >
          {data.jobs.length === 0 ? (
            <EmptyState
              icon={Activity}
              title="No discovery history"
              description="Discovery jobs appear here with their coverage, status and timestamps."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12.5px]">
                <thead className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-4">Started</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Regions</th>
                    <th className="py-2 pr-4">Resources</th>
                    <th className="py-2">Coverage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {data.jobs.map((job) => (
                    <tr key={job.id}>
                      <td className="py-2 pr-4 font-mono text-[11.5px] text-muted-foreground">
                        {new Date(job.startedAt).toLocaleString()}
                      </td>
                      <td className="py-2 pr-4">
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
                      <td className="py-2 pr-4">{job.regions.join(", ")}</td>
                      <td className="py-2 pr-4 tabular-nums">{job.resourceCount}</td>
                      <td className="py-2 text-muted-foreground">
                        {job.scans
                          .map(
                            (scan) =>
                              `${scan.service}/${scan.region}: ${scan.status}`,
                          )
                          .join(" · ") || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel
          title="Readiness factors"
          description="Why the readiness score looks the way it does."
        >
          {!data.readiness ? (
            <EmptyState
              icon={Sparkles}
              title="No assessment yet"
              description="The readiness score is computed only from discovered resources and the evidence attached to each finding."
            />
          ) : (
            <div className="space-y-3">
              <div className="flex items-end gap-2">
                <span className="text-4xl font-semibold tracking-tight tabular-nums">
                  {data.readiness.score}
                </span>
                <span className="pb-1 text-[12px] text-muted-foreground">
                  / 100 · {data.readiness.band}
                </span>
              </div>
              {data.readiness.factors.length === 0 ? (
                <p className="text-[12.5px] text-muted-foreground">
                  No deductions were triggered by the discovered configuration.
                </p>
              ) : (
                <ul className="space-y-2">
                  {data.readiness.factors.map((factor) => (
                    <li
                      key={factor.name}
                      className="rounded-lg border border-border/60 bg-background/35 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12.5px] font-medium">
                          {factor.name}
                        </span>
                        <span className="text-[11px] tabular-nums text-amber-300">
                          −{factor.impact}
                        </span>
                      </div>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                        {factor.reason}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
