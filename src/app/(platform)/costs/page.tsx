"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Loader2,
  RefreshCw,
  Wallet,
  TrendingDown,
  Info,
} from "lucide-react";

import { PageIntro } from "@/components/shell/topbar";
import { EmptyState, Notice, Panel, StatCard } from "@/components/infra/ui";
import { Button } from "@/components/ui/button";
import { CostBreakdownChart } from "@/components/infra/cost-breakdown-chart";

type Estimate = {
  monthlyUsd: number;
  currency: string;
  generatedAt: string;
  lines: {
    resourceId: string;
    resourceType: string;
    service: string;
    component: string;
    region: string;
    monthlyUsd: number;
    quantity: string;
    unitPriceUsd: number;
    unit: string;
    pricingSource: string;
    sku?: string;
    pricingRetrievedAt?: string;
  }[];
  assumptions: string[];
  missingComponents: string[];
  optimizations: {
    id: string;
    title: string;
    resourceId: string;
    estimatedMonthlySavingUsd: number;
    confidence: string;
    rationale: string;
    evidence: string[];
  }[];
  byRegion: { region: string; monthlyUsd: number }[];
  byService: { service: string; monthlyUsd: number }[];
};

export default function CostsPage() {
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/costs");
      const data = await res.json();
      if (!res.ok || !data.estimate) {
        setError(data.error ?? "Cost estimation is unavailable.");
        setEstimate(null);
        return;
      }
      setEstimate(data.estimate);
    } catch {
      setError("The cost API could not be reached.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      const res = await fetch("/api/costs").catch(() => null);
      if (cancelled) return;
      if (!res) {
        setError("The cost API could not be reached.");
        setLoading(false);
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.estimate) {
        setError(data.error ?? "Cost estimation is unavailable.");
        setLoading(false);
        return;
      }
      setEstimate(data.estimate);
      setLoading(false);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <PageIntro
        title="Cost intelligence"
        description="Monthly estimates built from AWS Price List API list prices for the exact instance types, volume types and database classes found in your inventory. Every line shows its source and retrieval time."
      >
        <Button size="sm" variant="outline" onClick={load} disabled={loading}>
          {loading ? (
            <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="mr-1.5 h-4 w-4" />
          )}
          Refresh pricing
        </Button>
      </PageIntro>

      {loading ? (
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Fetching AWS Price List data…
        </div>
      ) : error ? (
        <Notice tone="warn" title="Cost estimate unavailable">
          {error} A cost estimate requires a discovery snapshot and AWS
          credentials with Price List access. Nothing is estimated from memory.
        </Notice>
      ) : !estimate ? (
        <EmptyState
          icon={Wallet}
          title="Nothing to estimate yet"
          description="Run a discovery job first — the estimator prices only the resources AWS actually returned."
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Estimated monthly cost"
              value={`$${estimate.monthlyUsd.toFixed(2)}`}
              hint={`${estimate.currency} · list price, ${estimate.lines.length} priced components`}
              icon={Wallet}
              accent="blue"
            />
            <StatCard
              label="By region"
              value={estimate.byRegion.length}
              hint={estimate.byRegion.map((r) => r.region).join(", ") || "—"}
              icon={Info}
              accent="purple"
            />
            <StatCard
              label="By service"
              value={estimate.byService.length}
              hint={estimate.byService.map((s) => s.service).join(", ") || "—"}
              icon={Info}
              accent="cyan"
            />
            <StatCard
              label="Optimisation findings"
              value={estimate.optimizations.length}
              hint="Evidence-backed, from discovered configuration"
              icon={TrendingDown}
              accent="emerald"
            />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Panel
              className="lg:col-span-2"
              title="Cost breakdown"
              description="Estimated monthly list price per service and region."
            >
              <CostBreakdownChart
                byService={estimate.byService}
                byRegion={estimate.byRegion}
              />
            </Panel>

            <Panel
              title="Estimation assumptions"
              description="Read these before quoting a number to a customer."
            >
              <ul className="space-y-2">
                {estimate.assumptions.map((assumption) => (
                  <li
                    key={assumption}
                    className="flex gap-2 text-[12px] leading-relaxed text-muted-foreground"
                  >
                    <span className="text-brand-blue">•</span>
                    {assumption}
                  </li>
                ))}
              </ul>
              {estimate.missingComponents.length > 0 ? (
                <div className="mt-4 rounded-lg border border-amber-500/25 bg-amber-500/8 p-3">
                  <div className="flex items-center gap-1.5 text-[12px] font-medium text-amber-200">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Missing cost components ({estimate.missingComponents.length})
                  </div>
                  <ul className="mt-1.5 space-y-1">
                    {estimate.missingComponents.map((item) => (
                      <li key={item} className="text-[11.5px] text-muted-foreground">
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </Panel>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Panel
              title="Cost lines"
              description="Each line is traceable to an AWS Price List SKU and retrieval timestamp."
            >
              {estimate.lines.length === 0 ? (
                <p className="text-[12.5px] text-muted-foreground">
                  No component could be priced from the public Price List for the
                  discovered resources.
                </p>
              ) : (
                <div className="max-h-[420px] overflow-auto scrollbar-thin">
                  <table className="w-full text-left text-[12.5px]">
                    <thead className="sticky top-0 bg-card/95 text-[11px] uppercase tracking-wider text-muted-foreground backdrop-blur">
                      <tr>
                        <th className="py-2 pr-3">Resource</th>
                        <th className="py-2 pr-3">Component</th>
                        <th className="py-2 pr-3">Quantity</th>
                        <th className="py-2 pr-3">Unit price</th>
                        <th className="py-2">Monthly</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {estimate.lines.map((line) => (
                        <tr key={`${line.resourceId}-${line.component}`}>
                          <td className="py-2 pr-3 font-mono text-[11.5px]">
                            {line.resourceId}
                            <div className="text-[10.5px] text-muted-foreground">
                              {line.region} · {line.resourceType}
                            </div>
                          </td>
                          <td className="py-2 pr-3">
                            {line.component}
                            <div className="text-[10.5px] text-muted-foreground">
                              {line.pricingSource}
                              {line.pricingRetrievedAt
                                ? ` · ${new Date(line.pricingRetrievedAt).toLocaleString()}`
                                : ""}
                            </div>
                          </td>
                          <td className="py-2 pr-3 tabular-nums">{line.quantity}</td>
                          <td className="py-2 pr-3 tabular-nums">
                            ${line.unitPriceUsd.toFixed(6)}
                          </td>
                          <td className="py-2 tabular-nums">
                            ${line.monthlyUsd.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            <Panel
              title="Optimisation opportunities"
              description="Derived from discovered configuration. No saving is claimed without a priced basis."
            >
              {estimate.optimizations.length === 0 ? (
                <p className="text-[12.5px] text-muted-foreground">
                  No optimisation findings were raised for the discovered
                  configuration.
                </p>
              ) : (
                <ul className="space-y-3">
                  {estimate.optimizations.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-xl border border-border/60 bg-background/35 p-4"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[13px] font-medium">{item.title}</span>
                        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300">
                          {item.confidence} confidence
                        </span>
                      </div>
                      <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
                        {item.rationale}
                      </p>
                      <ul className="mt-2 space-y-1">
                        {item.evidence.map((line) => (
                          <li
                            key={line}
                            className="font-mono text-[11px] text-muted-foreground/80"
                          >
                            · {line}
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </>
      )}
    </>
  );
}
