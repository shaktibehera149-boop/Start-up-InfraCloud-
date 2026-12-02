"use client";

import { useEffect, useState } from "react";
import { Download, FileText, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";

import { PageIntro } from "@/components/shell/topbar";
import { EmptyState, Notice, Panel, StatCard } from "@/components/infra/ui";
import { Button } from "@/components/ui/button";

type Report = {
  meta: {
    title: string;
    organisation: string;
    generatedAt: string;
    accountLabel: string;
    accountId?: string;
    regions: string[];
    discoveryScannedAt?: string;
  };
  inventory: {
    summary: {
      total: number;
      byType: Record<string, number>;
      byRegion: Record<string, number>;
    };
    scans: { service: string; region: string; status: string; resourceCount: number }[];
  };
  readiness: { score: number; band: string } | null;
  risks: { risks: { name: string; severity: string }[] } | null;
  plan: { phases: { name: string }[] } | null;
  disclaimers: string[];
};

export default function ReportsPage() {
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/reports")
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (!data.report) {
          setError(data.error ?? "No report is available.");
          return;
        }
        setReport(data.report);
      })
      .catch(() => {
        if (!cancelled) setError("The reports API could not be reached.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function download(url: string, filename: string) {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  }

  function printReport() {
    const win = window.open("/api/reports?format=print-html", "_blank");
    if (!win) {
      toast.error("The print window was blocked by the browser");
      return;
    }
    win.addEventListener("load", () => {
      setTimeout(() => win.print(), 400);
    });
  }

  return (
    <>
      <PageIntro
        title="Reports"
        description="Assessment packs assembled from the same modules that power the dashboard — so a report never contains data the platform does not hold."
      >
        <Button
          size="sm"
          variant="outline"
          onClick={printReport}
          disabled={!report}
        >
          <Printer className="mr-1.5 h-4 w-4" />
          Print / Save as PDF
        </Button>
      </PageIntro>

      {loading ? (
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Building report…
        </div>
      ) : error ? (
        <Notice tone="warn" title="No report available">
          {error} A report needs a discovery snapshot to describe.
        </Notice>
      ) : !report ? (
        <EmptyState
          icon={FileText}
          title="Nothing to report"
          description="Run a discovery job and InfraCloud will assemble the full assessment pack."
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Resources in report"
              value={report.inventory.summary.total}
              icon={FileText}
              accent="blue"
            />
            <StatCard
              label="Readiness score"
              value={report.readiness?.score ?? "—"}
              hint={report.readiness?.band}
              icon={FileText}
              accent="purple"
            />
            <StatCard
              label="Risks"
              value={report.risks?.risks.length ?? 0}
              icon={FileText}
              accent="amber"
            />
            <StatCard
              label="Phases"
              value={report.plan?.phases.length ?? 0}
              icon={FileText}
              accent="cyan"
            />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Panel
              title="Download"
              description="Machine-readable formats for the raw material, and a print-ready document for the business."
            >
              <div className="space-y-2">
                {[
                  { format: "print-html", label: "Print-ready document (PDF via browser)", filename: "" },
                  { format: "text", label: "Full assessment (plain text)", filename: "infracloud-report.txt" },
                  { format: "json", label: "Complete report bundle (JSON)", filename: "infracloud-report.json" },
                  { format: "csv", label: "Resource inventory (CSV)", filename: "infracloud-inventory.csv" },
                  { format: "csv-risks", label: "Risk register (CSV)", filename: "infracloud-risks.csv" },
                  { format: "csv-costs", label: "Cost lines (CSV)", filename: "infracloud-costs.csv" },
                ].map((item) => (
                  <button
                    key={item.format}
                    onClick={() => {
                      if (item.format === "print-html") {
                        printReport();
                        return;
                      }
                      download(`/api/reports?format=${item.format}`, item.filename);
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/35 px-4 py-3 text-left transition-colors hover:border-brand-blue/40"
                  >
                    <span className="text-[13px]">{item.label}</span>
                    <Download className="h-4 w-4 text-muted-foreground" />
                  </button>
                ))}
              </div>
            </Panel>

            <Panel
              title="Report contents"
              description="What this pack covers and when it was produced."
            >
              <dl className="space-y-2 text-[12.5px]">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">Account</dt>
                  <dd>
                    {report.meta.accountLabel}{" "}
                    {report.meta.accountId
                      ? `(${report.meta.accountId})`
                      : "(identity not verified)"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">Regions</dt>
                  <dd>{report.meta.regions.join(", ") || "—"}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">Discovery scan</dt>
                  <dd>
                    {report.meta.discoveryScannedAt
                      ? new Date(report.meta.discoveryScannedAt).toLocaleString()
                      : "—"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">Report generated</dt>
                  <dd>{new Date(report.meta.generatedAt).toLocaleString()}</dd>
                </div>
              </dl>

              <div className="mt-4">
                <h4 className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  Sections
                </h4>
                <ol className="mt-1.5 space-y-1 text-[12.5px] text-muted-foreground">
                  <li>1. Inventory summary</li>
                  <li>2. Discovery coverage (per service and region)</li>
                  <li>3. Cost estimate with assumptions</li>
                  <li>4. Migration readiness with evidence and gaps</li>
                  <li>5. Risk register with mitigations</li>
                  <li>6. Migration plan with downtime and rollback</li>
                  <li>7. Limitations and disclaimers</li>
                </ol>
              </div>

              <div className="mt-4">
                <Notice tone="warn" title="Read the limitations section">
                  Every export carries the disclaimer list so a reader always
                  knows which parts are measured facts and which are estimates.
                </Notice>
              </div>
            </Panel>
          </div>
        </>
      )}
    </>
  );
}
