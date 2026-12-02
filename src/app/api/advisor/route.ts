import { NextResponse } from "next/server";

import { buildGroundingContext } from "@/lib/ai/context";
import { GroundedAdvisorProvider } from "@/lib/ai/grounded-advisor";
import { llmConfigFromEnv, OpenAiCompatibleAdvisor } from "@/lib/ai/llm-provider";
import type { AdvisorProvider } from "@/lib/ai/provider";
import { computeReadiness } from "@/lib/intelligence/readiness";
import { computeRisks } from "@/lib/intelligence/risks";
import { buildMigrationPlan } from "@/lib/intelligence/planner";
import { store } from "@/lib/store/memory";

export const runtime = "nodejs";

function selectProvider(): AdvisorProvider {
  const config = llmConfigFromEnv();
  if (config) {
    const llm = new OpenAiCompatibleAdvisor(config);
    if (llm.isEnabled()) return llm;
  }
  return new GroundedAdvisorProvider();
}

export async function GET() {
  return NextResponse.json({
    providers: [
      {
        id: "grounded",
        label: "Grounded local analysis",
        enabled: true,
        description:
          "Deterministic answers assembled from the discovery snapshot. No external calls and no cost.",
      },
      {
        id: "llm",
        label: "Configured LLM provider",
        enabled: Boolean(llmConfigFromEnv()),
        description:
          "Optional [OI]-compatible model, enabled through AI_API_BASE_URL, AI_API_KEY and AI_MODEL. Every answer is still grounded in the same facts.",
      },
    ],
  });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { question?: string };
  const question = (body.question ?? "").trim();

  if (question.length < 3) {
    return NextResponse.json(
      { error: "A question is required." },
      { status: 400 },
    );
  }

  const account = store.listAccounts()[0];
  const snapshot = account ? store.latestSnapshot(account.id) : undefined;

  if (!account || !snapshot) {
    return NextResponse.json(
      {
        error:
          "The advisor answers from discovered infrastructure. Connect an account and run discovery first.",
        answer: null,
      },
      { status: 409 },
    );
  }

  const job = store.listJobs().find((entry) => entry.id === snapshot.jobId);
  const scans = job?.scans ?? [];

  const context = buildGroundingContext({
    accountLabel: account.label,
    accountId: account.accountId,
    resources: snapshot.resources,
    scannedAt: snapshot.scannedAt,
    readiness: computeReadiness({
      resources: snapshot.resources,
      scans,
      requestedServices: account.services,
      regions: account.regions,
    }),
    risks: computeRisks({
      resources: snapshot.resources,
      scans,
      requestedServices: account.services,
    }),
    plan: buildMigrationPlan({
      resources: snapshot.resources,
      relations: snapshot.relations.map((relation) => ({
        sourceId: relation.sourceId,
        targetId: relation.targetId,
        label: relation.label,
        inferred: relation.inferred,
      })),
    }),
    cost: null,
  });

  const provider = selectProvider();

  try {
    const result = await provider.answer(question, context);
    return NextResponse.json({
      answer: result.answer,
      sources: result.sources,
      refused: result.refused,
      provider: result.provider,
      model: result.model,
      grounding: {
        account: context.accountLabel,
        scannedAt: context.scannedAt,
        resourceCount: context.totalResources,
        regions: context.regions,
        knownGaps: context.knownGaps,
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "The advisor provider could not be reached.",
        answer: null,
      },
      { status: 502 },
    );
  }
}
