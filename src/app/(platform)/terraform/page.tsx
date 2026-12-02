"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

import { PageIntro } from "@/components/shell/topbar";
import { EmptyState, Notice, Panel, StatCard } from "@/components/infra/ui";
import { Button } from "@/components/ui/button";

type Bundle = {
  files: { name: string; content: string }[];
  findings: { severity: string; message: string; resourceId?: string }[];
  summary: {
    resourceCount: number;
    byType: Record<string, number>;
    regions: string[];
  };
};

export default function TerraformPage() {
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/terraform")
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (!data.bundle) {
          setError(data.error ?? "Terraform generation is unavailable.");
          return;
        }
        setBundle(data.bundle);
        setActive(data.bundle.files[0]?.name ?? null);
      })
      .catch(() => {
        if (!cancelled) setError("The Terraform API could not be reached.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function downloadAll() {
    if (!bundle) return;
    bundle.files.forEach((file, index) => {
      const blob = new Blob([file.content], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = file.name;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (index < bundle.files.length - 1) {
        // stagger downloads so browsers do not collapse them
      }
    });
    toast.success(`${bundle.files.length} files downloaded`);
  }

  const activeFile = bundle?.files.find((file) => file.name === active);

  return (
    <>
      <PageIntro
        title="Terraform generator"
        description="Infrastructure-as-code generated from the discovered inventory. The output is a starting point for review — InfraCloud never applies infrastructure itself."
      >
        <Button
          size="sm"
          variant="outline"
          onClick={downloadAll}
          disabled={!bundle}
        >
          <Download className="mr-1.5 h-4 w-4" />
          Download all files
        </Button>
      </PageIntro>

      {loading ? (
        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Generating Terraform…
        </div>
      ) : error ? (
        <Notice tone="warn" title="Terraform generation unavailable">
          {error} Generation requires a discovery snapshot.
        </Notice>
      ) : !bundle ? (
        <EmptyState
          icon={Boxes}
          title="Nothing to generate"
          description="Run a discovery job and InfraCloud will produce a Terraform configuration for the resources it found."
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Resources modelled"
              value={bundle.summary.resourceCount}
              icon={Boxes}
              accent="blue"
            />
            <StatCard
              label="Generated files"
              value={bundle.files.length}
              hint="Including variables, outputs and README"
              icon={Boxes}
              accent="purple"
            />
            <StatCard
              label="Errors"
              value={bundle.findings.filter((f) => f.severity === "error").length}
              hint="Must be resolved before apply"
              icon={AlertTriangle}
              accent="amber"
            />
            <StatCard
              label="Warnings"
              value={bundle.findings.filter((f) => f.severity === "warning").length}
              hint="Review before apply"
              icon={ShieldCheck}
              accent="emerald"
            />
          </div>

          {bundle.findings.length > 0 ? (
            <div className="mt-4">
              <Panel
                title="Security and configuration findings"
                description="Raised by the generator against the discovered configuration."
              >
                <ul className="space-y-2">
                  {bundle.findings.map((finding, index) => (
                    <li
                      key={`${finding.resourceId ?? "bundle"}-${index}`}
                      className="flex gap-3 rounded-lg border border-border/60 bg-background/35 p-3"
                    >
                      {finding.severity === "error" ? (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                      ) : (
                        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                      )}
                      <div>
                        <div className="text-[12.5px] font-medium">
                          {finding.severity === "error" ? "Error" : "Warning"}
                          {finding.resourceId ? (
                            <span className="ml-2 font-mono text-[11px] text-muted-foreground">
                              {finding.resourceId}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
                          {finding.message}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </Panel>
            </div>
          ) : (
            <div className="mt-4">
              <Notice title="No findings raised">
                The generator did not detect a configuration problem in the
                discovered resources. The generated code still requires plan
                review before it is applied.
              </Notice>
            </div>
          )}

          <div className="mt-4 grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
            <Panel title="Files" description={`${bundle.files.length} files`}>
              <ul className="space-y-1">
                {bundle.files.map((file) => (
                  <li key={file.name}>
                    <button
                      onClick={() => setActive(file.name)}
                      className={`w-full rounded-lg border px-3 py-2 text-left font-mono text-[12px] transition-colors ${
                        active === file.name
                          ? "border-brand-blue/50 bg-brand-blue/12 text-foreground"
                          : "border-transparent text-muted-foreground hover:bg-accent/30"
                      }`}
                    >
                      {file.name}
                    </button>
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel
              title={activeFile?.name ?? "Preview"}
              description="Generated Terraform. Review it before use."
              action={
                activeFile ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      navigator.clipboard?.writeText(activeFile.content);
                      toast.success("File copied");
                    }}
                  >
                    <Copy className="mr-1.5 h-4 w-4" />
                    Copy
                  </Button>
                ) : null
              }
            >
              {activeFile ? (
                <pre className="max-h-[560px] overflow-auto rounded-xl border border-border/60 bg-background/50 p-4 font-mono text-[11.5px] leading-relaxed scrollbar-thin">
                  {activeFile.content}
                </pre>
              ) : (
                <p className="text-[12.5px] text-muted-foreground">
                  Select a file to preview it.
                </p>
              )}
            </Panel>
          </div>

          <div className="mt-4">
            <Notice title="Review is mandatory">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Run <code className="font-mono">terraform init</code>,{" "}
                <code className="font-mono">terraform validate</code> and read
                the full <code className="font-mono">terraform plan</code>{" "}
                before any apply. InfraCloud never applies infrastructure and
                never holds deployment credentials.
              </span>
            </Notice>
          </div>
        </>
      )}
    </>
  );
}
