import Link from "next/link";
import { ClipboardList, Radar } from "lucide-react";

import { PageIntro } from "@/components/shell/topbar";
import { EmptyState, Panel, StatCard } from "@/components/infra/ui";
import { Button } from "@/components/ui/button";
import { buildMigrationPlan } from "@/lib/intelligence/planner";
import { store } from "@/lib/store/memory";

export const dynamic = "force-dynamic";

export default function PlannerPage() {
  const account = store.listAccounts()[0];
  const snapshot = account ? store.latestSnapshot(account.id) : undefined;

  const plan = snapshot
    ? buildMigrationPlan({
        resources: snapshot.resources,
        relations: snapshot.relations.map((relation) => ({
          sourceId: relation.sourceId,
          targetId: relation.targetId,
          label: relation.label,
          inferred: relation.inferred,
        })),
      })
    : null;

  return (
    <>
      <PageIntro
        title="Migration planner"
        description="A phased plan generated from the discovered inventory: workloads are assigned a strategy, phases are ordered by blast radius, and every phase carries downtime and rollback guidance."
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
          icon={Radar}
          title="No migration plan yet"
          description="The planner works from the discovered workload inventory. Connect an account and run discovery first."
          action={
            <Button asChild size="sm">
              <Link href="/discovery">Go to discovery</Link>
            </Button>
          }
        />
      ) : plan ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Phases"
              value={plan.phases.length}
              hint="Ordered by blast radius"
              icon={ClipboardList}
              accent="blue"
            />
            <StatCard
              label="Workloads planned"
              value={plan.totalWorkloads}
              hint="Grouped from discovered resources"
              icon={Radar}
              accent="purple"
            />
            <StatCard
              label="Data to transfer"
              value={`${plan.dataTransfer.totalGiB} GiB`}
              hint={`Largest volume ${plan.dataTransfer.largestVolumeGiB} GiB`}
              icon={ClipboardList}
              accent="cyan"
            />
            <StatCard
              label="Known relations"
              value={plan.dependencies.knownRelations.length}
              hint="Infrastructure level only"
              icon={ClipboardList}
              accent="emerald"
            />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-4">
              {plan.phases.map((phase, index) => (
                <Panel
                  key={phase.id}
                  title={phase.name}
                  description={phase.objective}
                  action={
                    <span className="rounded-full border border-brand-blue/30 bg-brand-blue/10 px-2.5 py-0.5 text-[11px] text-brand-cyan">
                      {phase.affectedWorkloadIds.length} workloads
                    </span>
                  }
                >
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <h4 className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        Activities
                      </h4>
                      <ul className="mt-1.5 space-y-1.5">
                        {phase.activities.map((activity) => (
                          <li
                            key={activity}
                            className="flex gap-2 text-[12.5px] leading-relaxed text-muted-foreground"
                          >
                            <span className="text-brand-blue">•</span>
                            {activity}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-3">
                      <div>
                        <h4 className="text-[11px] uppercase tracking-wider text-muted-foreground">
                          Entry criteria
                        </h4>
                        <ul className="mt-1 space-y-1">
                          {phase.entryCriteria.map((item) => (
                            <li key={item} className="text-[12px] text-muted-foreground">
                              · {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <h4 className="text-[11px] uppercase tracking-wider text-muted-foreground">
                          Exit criteria
                        </h4>
                        <ul className="mt-1 space-y-1">
                          {phase.exitCriteria.map((item) => (
                            <li key={item} className="text-[12px] text-muted-foreground">
                              · {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 grid gap-3 border-t border-border/50 pt-3 md:grid-cols-2">
                    <div className="rounded-lg border border-border/50 bg-background/30 p-3">
                      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        Downtime
                      </div>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
                        {phase.downtimeNote}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border/50 bg-background/30 p-3">
                      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        Rollback
                      </div>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
                        {phase.rollback}
                      </p>
                    </div>
                  </div>

                  {index < plan.phases.length - 1 ? (
                    <div className="mt-4 flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-muted-foreground/60">
                      <span className="h-px flex-1 bg-border" />
                      next phase
                      <span className="h-px flex-1 bg-border" />
                    </div>
                  ) : null}
                </Panel>
              ))}
            </div>

            <div className="space-y-4">
              <Panel
                title="Strategy mix"
                description="Recommended strategy per classified workload."
              >
                <ul className="space-y-2">
                  {Object.entries(plan.strategySummary).map(([strategy, count]) => (
                    <li
                      key={strategy}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border/50 bg-background/30 px-3 py-2"
                    >
                      <span className="text-[12.5px] capitalize">{strategy}</span>
                      <span className="text-[13px] font-medium tabular-nums">
                        {count}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-[11.5px] leading-relaxed text-muted-foreground/80">
                  Strategies are assigned from discovered attributes. Read the
                  rationale for each workload in Infrastructure Intelligence.
                </p>
              </Panel>

              <Panel
                title="Data transfer"
                description="Transfer volume derived from discovered EBS allocations."
              >
                <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                  {plan.dataTransfer.note}
                </p>
                <dl className="mt-3 space-y-2 text-[12.5px]">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">Total EBS allocation</dt>
                    <dd>{plan.dataTransfer.totalGiB} GiB</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">Largest single volume</dt>
                    <dd>{plan.dataTransfer.largestVolumeGiB} GiB</dd>
                  </div>
                </dl>
              </Panel>

              <Panel title="Assumptions" description="Conditions this plan depends on.">
                <ul className="space-y-1.5">
                  {plan.assumptions.map((item) => (
                    <li
                      key={item}
                      className="flex gap-2 text-[12px] leading-relaxed text-muted-foreground"
                    >
                      <span className="text-brand-purple">•</span>
                      {item}
                    </li>
                  ))}
                </ul>
              </Panel>

              <Panel
                title="Open questions"
                description="Items that need a human answer before the plan is final."
              >
                <ul className="space-y-1.5">
                  {plan.openQuestions.map((item) => (
                    <li
                      key={item}
                      className="flex gap-2 text-[12px] leading-relaxed text-muted-foreground"
                    >
                      <span className="text-amber-300">?</span>
                      {item}
                    </li>
                  ))}
                </ul>
              </Panel>
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}
