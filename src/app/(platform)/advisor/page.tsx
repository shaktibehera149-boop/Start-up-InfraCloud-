"use client";

import { useState } from "react";
import { Loader2, Send, ShieldCheck, Sparkles, Wand2 } from "lucide-react";

import { PageIntro } from "@/components/shell/topbar";
import { Notice, Panel, StatusPill } from "@/components/infra/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Answer = {
  answer: string;
  sources: string[];
  refused: boolean;
  provider: string;
  model?: string;
  grounding?: {
    account: string;
    scannedAt?: string;
    resourceCount: number;
    regions: string[];
    knownGaps: string[];
  };
};

type Turn = {
  question: string;
  answer: Answer | null;
  error?: string;
};

const SUGGESTIONS = [
  "What did you find in my account?",
  "Which resources are exposed to the internet?",
  "How much will this cost per month?",
  "What is my migration readiness score?",
  "What is the migration strategy for each workload?",
  "Which database needs the most attention?",
];

export default function AdvisorPage() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);

  async function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    setQuestion("");
    setBusy(true);
    try {
      const res = await fetch("/api/advisor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });
      const data = await res.json();
      if (!res.ok || !data.answer) {
        setTurns((prev) => [
          ...prev,
          {
            question: trimmed,
            answer: null,
            error: data.error ?? "No answer.",
          },
        ]);
        return;
      }
      setTurns((prev) => [...prev, { question: trimmed, answer: data }]);
    } catch {
      setTurns((prev) => [
        ...prev,
        {
          question: trimmed,
          answer: null,
          error: "The advisor API could not be reached.",
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageIntro
        title="AI migration advisor"
        description="The advisor answers from a grounding context built out of your discovery snapshot. It has no access to anything else, so it cannot describe resources, prices or findings that InfraCloud has not observed."
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Panel
          title="Ask about your infrastructure"
          description="Answers cite the discovered facts they were derived from."
        >
          <div className="space-y-4">
            {turns.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border/80 px-5 py-10 text-center">
                <Wand2 className="mx-auto h-6 w-6 text-brand-purple" />
                <p className="mt-3 text-[13px] font-medium">
                  Ask a question about your discovered infrastructure
                </p>
                <p className="mx-auto mt-1 max-w-md text-[12px] leading-relaxed text-muted-foreground">
                  The advisor is grounded in the latest discovery snapshot. If a
                  question needs data InfraCloud does not have, it will say so
                  instead of guessing.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      onClick={() => ask(suggestion)}
                      className="rounded-full border border-border/70 px-3 py-1.5 text-[12px] text-muted-foreground transition-colors hover:border-brand-purple/50 hover:text-foreground"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {turns.map((turn, index) => (
                  <div key={index} className="space-y-2">
                    <div className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-brand-blue/15 px-4 py-2 text-[13px]">
                        {turn.question}
                      </div>
                    </div>
                    {turn.error ? (
                      <div className="rounded-2xl rounded-bl-sm border border-red-500/30 bg-red-500/10 px-4 py-3 text-[12.5px] text-red-200">
                        {turn.error}
                      </div>
                    ) : (
                      <div className="rounded-2xl rounded-bl-sm border border-border/60 bg-background/40 px-4 py-3">
                        <div className="mb-2 flex items-center gap-2">
                          <Sparkles className="h-3.5 w-3.5 text-brand-purple" />
                          <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
                            {turn.answer?.provider === "llm"
                              ? `Model: ${turn.answer.model}`
                              : "Grounded analysis"}
                          </span>
                          {turn.answer?.refused ? (
                            <StatusPill status="warn" label="insufficient data" />
                          ) : (
                            <StatusPill status="ok" label="grounded" />
                          )}
                        </div>
                        <pre className="whitespace-pre-wrap font-sans text-[12.5px] leading-relaxed text-foreground/90">
                          {turn.answer?.answer}
                        </pre>
                        {turn.answer?.sources && turn.answer.sources.length > 0 ? (
                          <details className="mt-3 border-t border-border/50 pt-2">
                            <summary className="cursor-pointer text-[11px] uppercase tracking-wider text-muted-foreground">
                              Sources ({turn.answer.sources.length})
                            </summary>
                            <ul className="mt-1.5 space-y-1">
                              {turn.answer.sources.map((source) => (
                                <li
                                  key={source}
                                  className="font-mono text-[11px] leading-relaxed text-muted-foreground/85"
                                >
                                  · {source}
                                </li>
                              ))}
                            </ul>
                          </details>
                        ) : null}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2 border-t border-border/50 pt-4">
              <Input
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !busy) void ask(question);
                }}
                placeholder="Ask about your discovered infrastructure…"
                className="h-10"
              />
              <Button onClick={() => ask(question)} disabled={busy} size="icon">
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </div>
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel
            title="How the advisor is grounded"
            description="What the model is allowed to see."
          >
            <ul className="space-y-2 text-[12.5px] leading-relaxed text-muted-foreground">
              <li className="flex gap-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                Only the latest discovery snapshot, readiness score, risk
                register, migration plan and priced cost lines are provided.
              </li>
              <li className="flex gap-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                Missing data is listed explicitly in the prompt, so the advisor
                is told what it does not know.
              </li>
              <li className="flex gap-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                The default provider is deterministic and local — it makes no
                external calls and costs nothing.
              </li>
              <li className="flex gap-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                An LLM provider stays optional. It is only enabled when the
                deployment sets AI_API_BASE_URL, AI_API_KEY and AI_MODEL.
              </li>
            </ul>
          </Panel>

          <Notice tone="warn" title="Not a security audit">
            The advisor describes what read-only discovery observed. It does not
            certify the security or compliance of your account.
          </Notice>
        </div>
      </div>
    </>
  );
}
