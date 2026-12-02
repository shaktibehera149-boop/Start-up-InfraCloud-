import type { DiscoveredResource, ServiceScanResult } from "@/lib/aws/types";
import type { RiskReport } from "@/lib/intelligence/risks";
import type { MigrationPlan } from "@/lib/intelligence/planner";
import type { CostEstimate } from "@/lib/cost/estimator";

export type ReportBundle = {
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
    resources: DiscoveredResource[];
    scans: ServiceScanResult[];
  };
  cost: CostEstimate | null;
  readiness: {
    score: number;
    band: string;
    factors: { name: string; impact: number; reason: string; evidence: string[] }[];
    gaps: { area: string; description: string; why: string }[];
  } | null;
  risks: RiskReport | null;
  plan: MigrationPlan | null;
  disclaimers: string[];
};

export function buildReport(input: {
  accountLabel: string;
  accountId?: string;
  resources: DiscoveredResource[];
  scans: ServiceScanResult[];
  readiness: ReportBundle["readiness"];
  risks: RiskReport | null;
  plan: MigrationPlan | null;
  cost: CostEstimate | null;
  discoveryScannedAt?: string;
  organisation?: string;
}): ReportBundle {
  const byType: Record<string, number> = {};
  const byRegion: Record<string, number> = {};
  for (const resource of input.resources) {
    byType[resource.type] = (byType[resource.type] ?? 0) + 1;
    byRegion[resource.region] = (byRegion[resource.region] ?? 0) + 1;
  }

  return {
    meta: {
      title: "InfraCloud infrastructure assessment",
      organisation: input.organisation ?? "Local development tenant",
      generatedAt: new Date().toISOString(),
      accountLabel: input.accountLabel,
      accountId: input.accountId,
      regions: [...new Set(input.resources.map((resource) => resource.region))].sort(),
      discoveryScannedAt: input.discoveryScannedAt,
    },
    inventory: {
      summary: {
        total: input.resources.length,
        byType,
        byRegion,
      },
      resources: input.resources,
      scans: input.scans,
    },
    cost: input.cost,
    readiness: input.readiness,
    risks: input.risks,
    plan: input.plan,
    disclaimers: [
      "This assessment is derived from read-only AWS API responses captured at the discovery timestamp shown above. It is not a complete inventory if any scan was denied, failed or out of scope.",
      "Cost figures are list-price estimates from the AWS Price List API. They are not invoices and exclude commitments, support, data transfer and usage-based services.",
      "Readiness, risk and plan findings cover the configuration InfraCloud observed. Utilisation telemetry, application dependencies and billing coverage were not available to this assessment.",
      "No statement in this report should be read as a security audit, a compliance certification or a performance review.",
    ],
  };
}

function csvCell(value: unknown): string {
  const text = value === undefined || value === null ? "" : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function reportToCsv(bundle: ReportBundle): string {
  const rows: string[] = [];
  rows.push(["Resource ID", "Type", "Region", "State", "Name"].join(","));
  for (const resource of bundle.inventory.resources) {
    rows.push(
      [
        csvCell(resource.id),
        csvCell(resource.type),
        csvCell(resource.region),
        csvCell(resource.state ?? ""),
        csvCell(resource.name),
      ].join(","),
    );
  }
  return rows.join("\n");
}

export function reportToCsvRisks(bundle: ReportBundle): string {
  const rows: string[] = [];
  rows.push(
    ["Risk", "Severity", "Category", "Affected resources", "Evidence", "Impact", "Mitigation"].join(","),
  );
  for (const risk of bundle.risks?.risks ?? []) {
    rows.push(
      [
        csvCell(risk.name),
        csvCell(risk.severity),
        csvCell(risk.category),
        csvCell(risk.affectedResourceIds.join(" ")),
        csvCell(risk.evidence.join(" | ")),
        csvCell(risk.businessImpact),
        csvCell(risk.mitigation),
      ].join(","),
    );
  }
  return rows.join("\n");
}

export function reportToCsvCosts(bundle: ReportBundle): string {
  const rows: string[] = [];
  rows.push(
    ["Resource ID", "Service", "Component", "Region", "Quantity", "Unit price USD", "Monthly USD", "Pricing source"].join(","),
  );
  for (const line of bundle.cost?.lines ?? []) {
    rows.push(
      [
        csvCell(line.resourceId),
        csvCell(line.service),
        csvCell(line.component),
        csvCell(line.region),
        csvCell(line.quantity),
        csvCell(line.unitPriceUsd),
        csvCell(line.monthlyUsd.toFixed(4)),
        csvCell(line.pricingSource),
      ].join(","),
    );
  }
  return rows.join("\n");
}

/**
 * Renders a plain-text report that can be printed to PDF from the browser.
 * A real PDF writer is intentionally not added yet — the print stylesheet keeps
 * the output business-presentation ready without pulling in a heavy dependency.
 */
export function reportToText(bundle: ReportBundle): string {
  const lines: string[] = [];
  lines.push(bundle.meta.title);
  lines.push("=".repeat(bundle.meta.title.length));
  lines.push("");
  lines.push(`Organisation      : ${bundle.meta.organisation}`);
  lines.push(`Account          : ${bundle.meta.accountLabel}${bundle.meta.accountId ? ` (${bundle.meta.accountId})` : ""}`);
  lines.push(`Regions          : ${bundle.meta.regions.join(", ") || "—"}`);
  lines.push(`Discovery scan   : ${bundle.meta.discoveryScannedAt ?? "—"}`);
  lines.push(`Report generated : ${bundle.meta.generatedAt}`);
  lines.push("");

  lines.push("1. INVENTORY SUMMARY");
  lines.push("-".repeat(60));
  lines.push(`Total discovered resources: ${bundle.inventory.summary.total}`);
  for (const [type, count] of Object.entries(bundle.inventory.summary.byType)) {
    lines.push(`  ${type.padEnd(24)} ${count}`);
  }
  lines.push("");

  lines.push("2. DISCOVERY COVERAGE");
  lines.push("-".repeat(60));
  if (bundle.inventory.scans.length === 0) {
    lines.push("  No scan results recorded.");
  }
  for (const scan of bundle.inventory.scans) {
    lines.push(
      `  ${scan.service}/${scan.region} — ${scan.status} (${scan.resourceCount} resources)`,
    );
    lines.push(`      ${scan.message}`);
  }
  lines.push("");

  lines.push("3. COST ESTIMATE");
  lines.push("-".repeat(60));
  if (!bundle.cost || bundle.cost.lines.length === 0) {
    lines.push("  No priced components are available for this account.");
  } else {
    lines.push(
      `  Estimated monthly cost (list price): ${bundle.cost.currency} ${bundle.cost.monthlyUsd.toFixed(2)}`,
    );
    for (const line of bundle.cost.lines) {
      lines.push(
        `  ${line.resourceId.padEnd(24)} ${line.component.padEnd(26)} ${line.monthlyUsd.toFixed(2).padStart(10)} ${line.region}`,
      );
    }
    lines.push("  Assumptions:");
    for (const assumption of bundle.cost.assumptions) {
      lines.push(`    - ${assumption}`);
    }
    if (bundle.cost.missingComponents.length > 0) {
      lines.push("  Missing components:");
      for (const missing of bundle.cost.missingComponents) {
        lines.push(`    - ${missing}`);
      }
    }
  }
  lines.push("");

  lines.push("4. MIGRATION READINESS");
  lines.push("-".repeat(60));
  if (!bundle.readiness) {
    lines.push("  No readiness assessment is available.");
  } else {
    lines.push(`  Score: ${bundle.readiness.score}/100 (${bundle.readiness.band})`);
    for (const factor of bundle.readiness.factors) {
      lines.push(`  - ${factor.name} (-${factor.impact}): ${factor.reason}`);
      for (const evidence of factor.evidence) {
        lines.push(`      evidence: ${evidence}`);
      }
    }
    lines.push("  Information gaps:");
    for (const gap of bundle.readiness.gaps) {
      lines.push(`    - ${gap.area}: ${gap.description}`);
    }
  }
  lines.push("");

  lines.push("5. RISK REGISTER");
  lines.push("-".repeat(60));
  if (!bundle.risks || bundle.risks.risks.length === 0) {
    lines.push("  No risks were raised by the detection rules.");
  }
  for (const risk of bundle.risks?.risks ?? []) {
    lines.push(`  [${risk.severity.toUpperCase()}] ${risk.name}`);
    lines.push(`      affected: ${risk.affectedResourceIds.join(", ") || "—"}`);
    lines.push(`      impact: ${risk.businessImpact}`);
    lines.push(`      mitigation: ${risk.mitigation}`);
  }
  lines.push("");

  lines.push("6. MIGRATION PLAN");
  lines.push("-".repeat(60));
  if (!bundle.plan) {
    lines.push("  No migration plan is available.");
  } else {
    for (const phase of bundle.plan.phases) {
      lines.push(`  ${phase.name}`);
      lines.push(`      objective: ${phase.objective}`);
      lines.push(`      downtime: ${phase.downtimeNote}`);
      lines.push(`      rollback: ${phase.rollback}`);
    }
  }
  lines.push("");

  lines.push("7. LIMITATIONS AND DISCLAIMERS");
  lines.push("-".repeat(60));
  for (const disclaimer of bundle.disclaimers) {
    lines.push(`  - ${disclaimer}`);
  }
  lines.push("");
  lines.push("Generated by InfraCloud — Intelligent Infrastructure. Smarter Cloud Migration.");

  return lines.join("\n");
}
