import Link from "next/link";
import { Brain, Database, Server, Sparkles, Boxes } from "lucide-react";

import { PageIntro } from "@/components/shell/topbar";
import { EmptyState, Notice, Panel, StatCard } from "@/components/infra/ui";
import { Button } from "@/components/ui/button";
import { buildOverview } from "@/lib/analytics/overview";
import { classifyWorkloads } from "@/lib/intelligence/workloads";
import { store } from "@/lib/store/memory";

export const dynamic = "force-dynamic";

export default function IntelligencePage() {
  const data = buildOverview();
  const resources = data.accounts.flatMap(
    (item) => store.latestSnapshot(item.account.id)?.resources ?? [],
  );
  const workloads = classifyWorkloads(resources);
  const readiness = data.readiness;

  return (
    <>
      <PageIntro
        title="Infrastructure intelligence"
        description="Scores are computed only from discovered configuration. Where AWS does not expose the data InfraCloud would need, the gap is reported instead of guessed."
      />

      {resources.length === 0 ? (
        <Notice tone="warn" title="No inventory to analyse">
          Intelligence runs on the latest discovery snapshot. Connect an account
          and run discovery first.
        </Notice>
      ) : null}

      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Readiness score"
          value={readiness ? `${readiness.score}/100` : "—"}
          hint={readiness ? `${readiness.band} band` : "Requires discovery"}
          icon={Sparkles}
          accent="cyan"
        />
        <StatCard
          label="Identified workloads"
          value={workloads.length}
          hint="Grouped from discovered resource evidence"
          icon={Boxes}
          accent="blue"
        />
        <StatCard
          label="Rehost candidates"
          value={
            workloads.filter((w) => w.recommendedStrategy === "rehost").length
          }
          hint="Lift-and-shift friendly"
          icon={Server}
          accent="purple"
        />
        <StatCard
          label="Replatform candidates"
          value={
            workloads.filter((w) => w.recommendedStrategy === "replatform").length
          }
          hint="Managed-service targets recommended"
          icon={Database}
          accent="emerald"
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel
          title="Migration readiness factors"
          description="Each deduction lists the discovered evidence behind it."
        >
          {!readiness || readiness.factors.length === 0 ? (
            <EmptyState
              icon={Brain}
              title={readiness ? "No deductions triggered" : "No assessment yet"}
              description={
                readiness
                  ? "The discovered configuration did not trigger any readiness deduction."
                  : "Run discovery to generate an explainable readiness assessment."
              }
            />
          ) : (
            <ul className="space-y-3">
              {readiness.factors.map((factor) => (
                <li
                  key={factor.name}
                  className="rounded-xl border border-border/60 bg-background/35 p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px] font-medium">{factor.name}</span>
                    <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300">
                      −{factor.impact} points
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] uppercase tracking-wider text-muted-foreground">
                    {factor.dimension}
                  </div>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">
                    {factor.reason}
                  </p>
                  <ul className="mt-2 space-y-1">
                    {factor.evidence.map((item) => (
                      <li
                        key={item}
                        className="font-mono text-[11px] text-muted-foreground/80"
                      >
                        · {item}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Information gaps"
          description="What InfraCloud cannot know from read-only discovery — and why it refuses to invent it."
        >
          {!readiness || readiness.gaps.length === 0 ? (
            <EmptyState
              icon={Brain}
              title="No gaps recorded"
              description="No missing-information markers were raised for the current snapshot."
            />
          ) : (
            <ul className="space-y-3">
              {readiness.gaps.map((gap) => (
                <li
                  key={gap.area}
                  className="rounded-xl border border-border/60 bg-background/35 p-4"
                >
                  <div className="text-[13px] font-medium">{gap.area}</div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                    {gap.description}
                  </p>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground/70">
                    {gap.why}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="mt-4">
        <Panel
          title="Workload classification"
          description="Workloads grouped from discovered resources, with a migration strategy and the evidence behind it."
          action={
            <Button asChild size="sm" variant="outline">
              <Link href="/architecture">Open architecture</Link>
            </Button>
          }
        >
          {workloads.length === 0 ? (
            <EmptyState
              icon={Boxes}
              title="No workloads classified"
              description="Workload classification needs a discovery snapshot."
            />
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {workloads.map((workload) => (
                <div
                  key={workload.id}
                  className="rounded-xl border border-border/60 bg-background/35 p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[13.5px] font-medium">{workload.name}</div>
                      <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                        {workload.category} · confidence {workload.confidence}
                      </div>
                    </div>
                    <span className="rounded-full border border-brand-blue/30 bg-brand-blue/10 px-2 py-0.5 text-[11px] text-brand-cyan">
                      {workload.recommendedStrategy}
                    </span>
                  </div>
                  <ul className="mt-2.5 space-y-1">
                    {workload.evidence.map((item) => (
                      <li
                        key={item}
                        className="font-mono text-[11px] text-muted-foreground/80"
                      >
                        · {item}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2.5 text-[12px] leading-relaxed text-muted-foreground">
                    {workload.strategyRationale}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
