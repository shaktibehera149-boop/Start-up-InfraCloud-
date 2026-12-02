import { contextToPrompt, type GroundingContext } from "./context";
import type { AdvisorAnswer, AdvisorProvider } from "./provider";

type Intent =
  | "cost"
  | "risk"
  | "readiness"
  | "migration"
  | "architecture"
  | "inventory"
  | "resource"
  | "unknown";

const INTENT_PATTERNS: { intent: Intent; pattern: RegExp }[] = [
  { intent: "cost", pattern: /\b(cost|spend|spending|budget|price|pricing|expensive|bill)\b/i },
  { intent: "risk", pattern: /\b(risk|risks|danger|exposure|vulnerab|unsafe|open to the internet|security)\b/i },
  { intent: "readiness", pattern: /\b(readiness|ready|score|migratability|how ready)\b/i },
  { intent: "migration", pattern: /\b(migration plan|strategy|strategies|wave|phase|cutover|rollback|rehost|replatform|refactor)\b/i },
  { intent: "architecture", pattern: /\b(architecture|topology|vpc|subnet|network|diagram|relationship|connected)\b/i },
  { intent: "inventory", pattern: /\b(how many|list|count|inventory|resources|what do we have|summary|overview)\b/i },
  { intent: "resource", pattern: /\b(i-[0-9a-f]{6,}|vol-|vpc-|subnet-|sg-|db-|bucket)\b/i },
];

function detectIntent(question: string): Intent {
  for (const entry of INTENT_PATTERNS) {
    if (entry.pattern.test(question)) return entry.intent;
  }
  return "unknown";
}

function money(value: number): string {
  return `$${value.toFixed(2)}`;
}

/**
 * Deterministic, fully grounded advisor.
 *
 * Every answer is assembled from the grounding context. When the question
 * needs data the platform does not have, the advisor refuses and explains what
 * is missing instead of producing a plausible-sounding answer.
 */
export class GroundedAdvisorProvider implements AdvisorProvider {
  readonly id = "grounded";
  readonly label = "Grounded local analysis";

  isEnabled(): boolean {
    return true;
  }

  async answer(
    question: string,
    context: GroundingContext,
  ): Promise<AdvisorAnswer> {
    const intent = detectIntent(question);
    const sources: string[] = [];

    switch (intent) {
      case "cost": {
        if (!context.cost || context.cost.lines.length === 0) {
          return {
            answer:
              "I cannot give a cost answer yet: no component of the discovered inventory could be priced from the AWS Price List API. Run a discovery job and confirm the pricing request succeeds before asking about cost.",
            sources: [],
            refused: true,
            provider: this.id,
          };
        }
        sources.push(
          `Cost estimate generated ${context.cost.generatedAt} from the AWS Price List API`,
        );
        const byService = context.cost.byService
          .map((entry) => `  - ${entry.service}: ${money(entry.monthlyUsd)} per month`)
          .join("\n");
        const top = [...context.cost.lines]
          .sort((a, b) => b.monthlyUsd - a.monthlyUsd)
          .slice(0, 5)
          .map(
            (line) =>
              `  - ${line.resourceId} (${line.service}, ${line.region}): ${money(line.monthlyUsd)} — ${line.component}`,
          )
          .join("\n");
        return {
          answer: [
            `Estimated monthly list cost for ${context.accountLabel}: ${money(context.cost.monthlyUsd)} (${context.cost.currency}).`,
            "",
            "By service:",
            byService,
            "",
            "Largest cost lines:",
            top,
            "",
            "Assumptions that change this number:",
            ...context.cost.assumptions.map((a) => `  - ${a}`),
          ].join("\n"),
          sources,
          refused: false,
          provider: this.id,
        };
      }

      case "risk": {
        if (!context.risks || context.risks.risks.length === 0) {
          return {
            answer:
              "No risk rule fired against the discovered configuration. That is not the same as a clean bill of health: " +
              context.knownGaps.join("; ").toLowerCase() +
              ". Run the Risk Intelligence module for the full evidence and mitigations.",
            sources: ["Risk detection rules applied to the latest discovery snapshot"],
            refused: false,
            provider: this.id,
          };
        }
        sources.push(
          `${context.risks.risks.length} findings from the latest discovery snapshot`,
        );
        const blocks = context.risks.risks.map((risk) => {
          sources.push(`${risk.name}: ${risk.evidence.join("; ")}`);
          return `  [${risk.severity.toUpperCase()}] ${risk.name}
    affected: ${risk.affectedResourceIds.join(", ") || "coverage gap"}
    mitigation: ${risk.mitigation}`;
        });
        const gaps = context.risks.coverageGaps
          .map((gap) => `  - ${gap.area}: ${gap.description}`)
          .join("\n");
        return {
          answer: [
            `${context.risks.risks.length} risks were raised against the discovered configuration:`,
            "",
            ...blocks,
            "",
            "What I could not assess:",
            gaps,
          ].join("\n"),
          sources,
          refused: false,
          provider: this.id,
        };
      }

      case "readiness": {
        if (!context.readiness) {
          return {
            answer:
              "There is no readiness assessment yet — it is computed from a discovery snapshot, and no snapshot exists for this account.",
            sources: [],
            refused: true,
            provider: this.id,
          };
        }
        sources.push(
          `Readiness score ${context.readiness.score}/100 computed ${context.readiness.computedFrom.generatedAt}`,
        );
        const factors = context.readiness.factors.map((factor) => {
          sources.push(`${factor.name}: ${factor.evidence.join("; ")}`);
          return `  - ${factor.name} (−${factor.impact}): ${factor.reason}`;
        });
        return {
          answer: [
            `Migration readiness for ${context.accountLabel} is ${context.readiness.score}/100 (${context.readiness.band}).`,
            "",
            "Deductions:",
            ...(factors.length > 0 ? factors : ["  - none triggered"]),
            "",
            "Information gaps that limit this score:",
            ...context.readiness.gaps.map((gap) => `  - ${gap.area}: ${gap.description}`),
          ].join("\n"),
          sources,
          refused: false,
          provider: this.id,
        };
      }

      case "migration": {
        if (!context.plan) {
          return {
            answer:
              "There is no migration plan yet. It is generated from the discovered workload inventory, so run discovery first.",
            sources: [],
            refused: true,
            provider: this.id,
          };
        }
        sources.push(
          `Migration plan generated from ${context.plan.totalWorkloads} classified workloads`,
        );
        const phases = context.plan.phases
          .map(
            (phase) =>
              `  ${phase.name} — ${phase.objective}\n    downtime: ${phase.downtimeNote}\n    rollback: ${phase.rollback}`,
          )
          .join("\n");
        const strategies = Object.entries(context.plan.strategySummary)
          .filter(([, count]) => count > 0)
          .map(([strategy, count]) => `  - ${strategy}: ${count} workload(s)`)
          .join("\n");
        return {
          answer: [
            `Migration plan for ${context.accountLabel} (${context.plan.totalWorkloads} workloads):`,
            "",
            "Recommended strategies:",
            strategies,
            "",
            "Phases:",
            phases,
            "",
            "Open questions that still need a human answer:",
            ...context.plan.openQuestions.map((q) => `  - ${q}`),
          ].join("\n"),
          sources,
          refused: false,
          provider: this.id,
        };
      }

      case "architecture": {
        sources.push(
          `Architecture facts from ${context.totalResources} discovered resources in ${context.regions.join(", ")}`,
        );
        return {
          answer: [
            `Architecture of ${context.accountLabel} as discovered:`,
            `  regions: ${context.regions.join(", ") || "none"}`,
            ...Object.entries(context.resourceCounts).map(
              ([type, count]) => `  ${type}: ${count}`,
            ),
            "",
            context.instances.length > 0
              ? "Compute:\n" +
                context.instances
                  .map(
                    (instance) =>
                      `  - ${instance.id}: ${instance.type} in ${instance.region}, AZ ${instance.az ?? "unknown"}, public IP ${instance.publicIp ?? "none"}, ${instance.sgCount} security group(s)`,
                  )
                  .join("\n")
              : "No EC2 instances were discovered.",
            "",
            context.databases.length > 0
              ? "Databases:\n" +
                context.databases
                  .map(
                    (database) =>
                      `  - ${database.id}: ${database.engine} ${database.version}, ${database.instanceClass}, ${database.storageGiB}GiB, Multi-AZ ${database.multiAz}`,
                  )
                  .join("\n")
              : "No RDS instances were discovered.",
            "",
            "Only relationships that the AWS APIs actually stated are shown; inferred edges are labelled as inferred in the Architecture Explorer.",
          ].join("\n"),
          sources,
          refused: false,
          provider: this.id,
        };
      }

      case "inventory": {
        sources.push(`Inventory of ${context.totalResources} resources`);
        return {
          answer: [
            `Inventory discovered for ${context.accountLabel}${context.accountId ? ` (${context.accountId})` : ""}:`,
            `  regions scanned: ${context.regions.join(", ") || "none"}`,
            `  total resources: ${context.totalResources}`,
            ...Object.entries(context.resourceCounts).map(
              ([type, count]) => `  ${type}: ${count}`,
            ),
            context.scannedAt
              ? `  discovery scan completed: ${context.scannedAt}`
              : "  no discovery timestamp available",
          ].join("\n"),
          sources,
          refused: false,
          provider: this.id,
        };
      }

      case "resource": {
        const needle = question.toLowerCase();
        const matches = context.instances
          .concat(
            context.volumes.map((volume) => ({
              id: volume.id,
              region: volume.region,
              type: `${volume.sizeGiB}GiB ${volume.type} (encrypted=${volume.encrypted})`,
              state: undefined,
              az: undefined,
              publicIp: undefined,
              sgCount: 0,
            })),
          )
          .filter((resource) => resource.id.toLowerCase().includes(needle));
        const databases = context.databases.filter((database) =>
          database.id.toLowerCase().includes(needle),
        );
        if (matches.length === 0 && databases.length === 0) {
          return {
            answer:
              "No discovered resource matches that identifier. I can only answer about resources that the discovery snapshot actually contains.",
            sources: [],
            refused: true,
            provider: this.id,
          };
        }
        for (const match of matches) {
          sources.push(`${match.id}: ${match.type} in ${match.region}`);
        }
        for (const database of databases) {
          sources.push(
            `${database.id}: ${database.engine} ${database.version} in ${database.region}`,
          );
        }
        return {
          answer: [
            "Matching discovered resources:",
            ...matches.map(
              (match) =>
                `  - ${match.id} (${match.region}): ${match.type}, state ${match.state ?? "unknown"}`,
            ),
            ...databases.map(
              (database) =>
                `  - ${database.id} (${database.region}): ${database.engine} ${database.version}, ${database.instanceClass}, ${database.storageGiB}GiB, Multi-AZ ${database.multiAz}`,
            ),
          ].join("\n"),
          sources,
          refused: false,
          provider: this.id,
        };
      }

      default:
        return {
          answer: [
            "I can only answer from discovered infrastructure, and this question does not map to anything in the snapshot.",
            "",
            "I can answer questions about:",
            "  - the inventory (how many resources, which regions, what types)",
            "  - the architecture (instances, databases, networking, relationships)",
            "  - estimated cost and its assumptions",
            "  - migration readiness and what deducted points",
            "  - risks, evidence and mitigations",
            "  - the migration plan, phases, downtime and rollback",
            "",
            "I cannot answer questions about application behaviour, utilisation, billing history or anything not returned by the AWS APIs, because InfraCloud does not have that data.",
          ].join("\n"),
          sources: [],
          refused: true,
          provider: this.id,
        };
    }
  }
}

export function groundingPrompt(question: string, context: GroundingContext): string {
  return [
    "You are the InfraCloud migration advisor.",
    "Answer only from the FACTS below. If the facts do not contain the answer, say so explicitly.",
    "Never invent resources, prices, compatibility results or security findings.",
    "",
    "FACTS:",
    contextToPrompt(context),
    "",
    `QUESTION: ${question}`,
  ].join("\n");
}
