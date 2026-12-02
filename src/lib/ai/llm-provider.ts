import { contextToPrompt, type GroundingContext } from "./context";
import { groundingPrompt } from "./grounded-advisor";
import type { AdvisorAnswer, AdvisorProvider } from "./provider";

export type LlmProviderConfig = {
  baseUrl: string;
  apiKey: string;
  model: string;
  maxTokens: number;
};

/**
 * Optional LLM provider that speaks the OpenAI-compatible chat completions
 * shape. It is only used when the deployment explicitly configures a key, so
 * the platform never incurs API spend by default.
 */
export class OpenAiCompatibleAdvisor implements AdvisorProvider {
  readonly id = "llm";
  readonly label: string;

  constructor(private readonly config: LlmProviderConfig) {
    this.label = `${config.model} (${config.baseUrl})`;
  }

  isEnabled(): boolean {
    return Boolean(this.config.baseUrl && this.config.apiKey && this.config.model);
  }

  async answer(
    question: string,
    context: GroundingContext,
  ): Promise<AdvisorAnswer> {
    const response = await fetch(`${this.config.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model: this.config.model,
        max_tokens: this.config.maxTokens,
        temperature: 0,
        messages: [
          {
            role: "system",
            content:
              "You are the InfraCloud migration advisor. Answer only from the FACTS provided. If the facts do not contain the answer, state that explicitly. Never invent resources, prices, compatibility results or security findings. Be concise and reference resource identifiers.",
          },
          {
            role: "user",
            content: groundingPrompt(question, context),
          },
        ],
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(
        `AI provider returned ${response.status}: ${detail.slice(0, 200)}`,
      );
    }

    const payload = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };

    const answer = payload.choices?.[0]?.message?.content?.trim();
    if (!answer) {
      throw new Error("AI provider returned an empty answer");
    }

    return {
      answer,
      sources: [
        `Grounding context built from the discovery snapshot of ${context.accountLabel}`,
      ],
      refused: false,
      provider: this.id,
      model: this.config.model,
      usage: {
        promptTokens: payload.usage?.prompt_tokens,
        completionTokens: payload.usage?.completion_tokens,
      },
    };
  }
}

export function llmConfigFromEnv(): LlmProviderConfig | null {
  const baseUrl = process.env.AI_API_BASE_URL;
  const apiKey = process.env.AI_API_KEY;
  const model = process.env.AI_MODEL;
  if (!baseUrl || !apiKey || !model) return null;
  return {
    baseUrl,
    apiKey,
    model,
    maxTokens: Number(process.env.AI_MAX_TOKENS ?? 1200),
  };
}

export function groundingSummary(context: GroundingContext): string {
  return contextToPrompt(context);
}
