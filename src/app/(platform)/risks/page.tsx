import Link from "next/link";
import { AlertTriangle, ShieldAlert, ShieldCheck } from "lucide-react";

import { PageIntro } from "@/components/shell/topbar";
import { EmptyState, Panel, StatCard } from "@/components/infra/ui";
import { Button } from "@/components/ui/button";
import { computeRisks } from "@/lib/intelligence/risks";
import { store } from "@/lib/store/memory";
import { StatusPill } from "@/components/infra/ui";

export const dynamic = "force-dynamic";

const SEVERITY_COLOR: Record<string, string> = {
  critical: "border-red-500/40 bg-red-500/12 text-red-300",
  high: "border-orange-500/40 bg-orange-500/12 text-orange-300",
  medium: "border-amber-500/40 bg-amber-500/12 text-amber-300",
  low: "border-sky-500/40 bg-sky-500/12 text-sky-300",
  info: "border-border bg-muted/40 text-muted-foreground",
};

export default function RisksPage() {
  const account = store.listAccounts()[0];
  const snapshot = account ? store.latestSnapshot(account.id) : undefined;
  const job = store
    .listJobs()
    .find((entry) => entry.id === snapshot?.jobId);

  const report = snapshot
    ? computeRisks({
        resources: snapshot.resources,
        scans: job?.scans ?? [],
        requestedServices: account?.services ?? [],
      })
    : null;

  const totalRisks =
    (report?.counts.critical ?? 0) +
    (report?.counts.high ?? 0) +
    (report?.counts.medium ?? 0) +
    (report?.counts.low ?? 0) +
    (report?.counts.info ?? 0);

  return (
    <>
      <PageIntro
        title="Risk intelligence"
        description="A risk register built from the discovered configuration. Each finding names the affected resources and the exact attribute that triggered it — and what is still unknown is stated explicitly."
      >
        {snapshot ? (
          <span className="text-[11.5px] text-muted-foreground">
            Based on the scan of{" "}
            {new Date(snapshot.scannedAt).toLocaleString()}
          </span>
        ) : null}
      </PageIntro>

      {!snapshot ? (
        <EmptyState
          icon={ShieldAlert}
          title="No risk assessment yet"
          description="Run a discovery job first. InfraCloud derives risk from discovered configuration only — it never audits a system it has not observed."
          action={
            <Button asChild size="sm">
              <Link href="/discovery">Go to discovery</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard
              label="Critical"
              value={report?.counts.critical ?? 0}
              icon={AlertTriangle}
              accent="amber"
            />
            <StatCard
              label="High"
              value={report?.counts.high ?? 0}
              icon={AlertTriangle}
              accent="amber"
            />
            <StatCard
              label="Medium"
              value={report?.counts.medium ?? 0}
              icon={AlertTriangle}
              accent="amber"
            />
            <StatCard
              label="Low / info"
              value={(report?.counts.low ?? 0) + (report?.counts.info ?? 0)}
              icon={ShieldCheck}
              accent="emerald"
            />
            <StatCard
              label="Total findings"
              value={totalRisks}
              hint={`${report?.computedFrom.resourceCount ?? 0} resources analysed`}
              icon={ShieldAlert}
              accent="blue"
            />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
            <Panel
              title="Risk register"
              description="Severity, evidence, business impact and mitigation for every finding."
            >
              {!report || report.risks.length === 0 ? (
                <EmptyState
                  icon={ShieldCheck}
                  title="No risks detected"
                  description="The discovered configuration did not trigger any risk rule. Review the coverage gaps to see what could not be assessed."
                />
              ) : (
                <ul className="space-y-3">
                  {report.risks.map((risk) => (
                    <li
                      key={risk.id}
                      className="rounded-xl border border-border/60 bg-background/35 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-medium">{risk.name}</div>
                          <div className="mt-0.5 text-[11px] uppercase tracking-wider text-muted-foreground">
                            {risk.category} · {risk.affectedResourceCount} resource
                            {risk.affectedResourceCount === 1 ? "" : "s"}
                          </div>
                        </div>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${SEVERITY_COLOR[risk.severity]}`}
                        >
                          {risk.severity}
                        </span>
                      </div>

                      <div className="mt-3">
                        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                          Evidence
                        </div>
                        <ul className="mt-1 space-y-1">
                          {risk.evidence.map((item) => (
                            <li
                              key={item}
                              className="font-mono text-[11px] leading-relaxed text-muted-foreground/90"
                            >
                              · {item}
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <div>
                          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                            Business impact
                          </div>
                          <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
                            {risk.businessImpact}
                          </p>
                        </div>
                        <div>
                          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                            Recommended mitigation
                          </div>
                          <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
                            {risk.mitigation}
                          </p>
                        </div>
                      </div>

                      {risk.affectedResourceIds.length > 0 ? (
                        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border/50 pt-3">
                          {risk.affectedResourceIds.slice(0, 12).map((id) => (
                            <span
                              key={id}
                              className="rounded-md border border-border/60 px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground"
                            >
                              {id}
                            </span>
                          ))}
                          {risk.affectedResourceIds.length > 12 ? (
                            <span className="text-[10.5px] text-muted-foreground">
                              +{risk.affectedResourceIds.length - 12} more
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <div className="space-y-4">
              <Panel
                title="Coverage gaps"
                description="What InfraCloud could not assess, and why it refuses to guess."
              >
                {report?.coverageGaps.length ? (
                  <ul className="space-y-3">
                    {report.coverageGaps.map((gap) => (
                      <li
                        key={gap.area}
                        className="rounded-lg border border-border/60 bg-background/35 p-3"
                      >
                        <div className="text-[12.5px] font-medium">{gap.area}</div>
                        <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                          {gap.description}
                        </p>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground/70">
                          {gap.why}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[12.5px] text-muted-foreground">
                    No coverage gaps were raised.
                  </p>
                )}
              </Panel>

              <Panel title="Scope" description="What this assessment covers.">
                <dl className="space-y-2 text-[12.5px]">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">Resources analysed</dt>
                    <dd>{report?.computedFrom.resourceCount ?? 0}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">Services scanned</dt>
                    <dd>
                      {report?.computedFrom.scannedServices.join(", ") || "—"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">Assessment type</dt>
                    <dd>
                      <StatusPill status="info" label="configuration review" />
                    </dd>
                  </div>
                </dl>
                <p className="mt-4 text-[11.5px] leading-relaxed text-muted-foreground/80">
                  This is a configuration review of what the AWS APIs returned. It
                  is not a penetration test and not a complete security audit.
                </p>
              </Panel>
            </div>
          </div>
        </>
      )}
    </>
  );
}
