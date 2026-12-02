import type { GroundingContext } from "./context";

export type AdvisorAnswer = {
  answer: string;
  /** The exact discovered facts the answer is derived from. */
  sources: string[];
  /** True when the advisor declined to answer for lack of data. */
  refused: boolean;
  provider: string;
  model?: string;
  /** Estimated token usage when an external model was used. */
  usage?: { promptTokens?: number; completionTokens?: number };
};

/**
 * Provider abstraction for the migration advisor.
 *
 * The default provider answers deterministically from the grounding context, so
 * the feature works with zero cost and zero external calls. An LLM provider can
 * be enabled by configuration without touching any other layer.
 */
export interface AdvisorProvider {
  readonly id: string;
  readonly label: string;
  isEnabled(): boolean;
  answer(question: string, context: GroundingContext): Promise<AdvisorAnswer>;
}
