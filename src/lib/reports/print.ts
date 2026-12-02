import type { ReportBundle } from "./builder";

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Renders the report as a print-ready HTML document. The browser's own
 * "Save as PDF" produces the PDF, so no heavyweight PDF dependency is needed.
 */
export function printHtml(bundle: ReportBundle): string {
  const rows = bundle.inventory.resources
    .map(
      (resource) => `<tr>
        <td class="mono">${escapeHtml(resource.id)}</td>
        <td>${escapeHtml(resource.type)}</td>
        <td>${escapeHtml(resource.region)}</td>
        <td>${escapeHtml(resource.state ?? "—")}</td>
      </tr>`,
    )
    .join("\n");

  const scanRows = bundle.inventory.scans
    .map(
      (scan) => `<tr>
        <td>${escapeHtml(scan.service)}</td>
        <td>${escapeHtml(scan.region)}</td>
        <td class="status-${escapeHtml(scan.status)}">${escapeHtml(scan.status)}</td>
        <td>${escapeHtml(scan.resourceCount)}</td>
        <td>${escapeHtml(scan.message)}</td>
      </tr>`,
    )
    .join("\n");

  const riskBlocks = (bundle.risks?.risks ?? [])
    .map(
      (risk) => `<div class="risk sev-${escapeHtml(risk.severity)}">
        <div class="risk-head"><span class="sev">${escapeHtml(risk.severity.toUpperCase())}</span> ${escapeHtml(risk.name)}</div>
        <div class="risk-meta">Affected: ${escapeHtml(risk.affectedResourceIds.join(", ") || "—")}</div>
        <p><strong>Evidence:</strong> ${escapeHtml(risk.evidence.join(" · "))}</p>
        <p><strong>Business impact:</strong> ${escapeHtml(risk.businessImpact)}</p>
        <p><strong>Mitigation:</strong> ${escapeHtml(risk.mitigation)}</p>
      </div>`,
    )
    .join("\n");

  const phaseBlocks = (bundle.plan?.phases ?? [])
    .map(
      (phase) => `<div class="phase">
        <h3>${escapeHtml(phase.name)}</h3>
        <p class="muted">${escapeHtml(phase.objective)}</p>
        <ul>${phase.activities.map((activity) => `<li>${escapeHtml(activity)}</li>`).join("")}</ul>
        <p><strong>Downtime:</strong> ${escapeHtml(phase.downtimeNote)}</p>
        <p><strong>Rollback:</strong> ${escapeHtml(phase.rollback)}</p>
      </div>`,
    )
    .join("\n");

  const costRows = (bundle.cost?.lines ?? [])
    .map(
      (line) => `<tr>
        <td class="mono">${escapeHtml(line.resourceId)}</td>
        <td>${escapeHtml(line.component)}</td>
        <td>${escapeHtml(line.region)}</td>
        <td class="num">${escapeHtml(line.quantity)}</td>
        <td class="num">${line.unitPriceUsd.toFixed(6)}</td>
        <td class="num">${line.monthlyUsd.toFixed(2)}</td>
      </tr>`,
    )
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(bundle.meta.title)}</title>
<style>
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #111827; margin: 0; padding: 28px; font-size: 12px; line-height: 1.55; }
  h1 { font-size: 22px; margin: 0 0 4px; letter-spacing: -0.3px; }
  h2 { font-size: 14px; margin: 26px 0 8px; padding-bottom: 5px; border-bottom: 2px solid #4f46e5; text-transform: uppercase; letter-spacing: 0.08em; }
  h3 { font-size: 13px; margin: 0 0 4px; }
  .sub { color: #6b7280; margin: 0 0 18px; font-size: 11px; }
  .meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 24px; background: #f5f6fa; border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px 14px; }
  .meta div { display: flex; justify-content: space-between; gap: 12px; }
  .meta span:first-child { color: #6b7280; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { text-align: left; padding: 5px 8px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
  th { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #6b7280; background: #f9fafb; }
  .mono { font-family: ui-monospace, "SFMono-Regular", Menlo, monospace; font-size: 11px; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .status-ok { color: #047857; font-weight: 600; }
  .status-access_denied, .status-failed { color: #b91c1c; font-weight: 600; }
  .status-unsupported, .status-skipped { color: #b45309; font-weight: 600; }
  .risk { border: 1px solid #e5e7eb; border-left-width: 4px; border-radius: 6px; padding: 9px 12px; margin-bottom: 9px; page-break-inside: avoid; }
  .sev-critical { border-left-color: #dc2626; }
  .sev-high { border-left-color: #ea580c; }
  .sev-medium { border-left-color: #d97706; }
  .sev-low { border-left-color: #0284c7; }
  .sev-info { border-left-color: #6b7280; }
  .risk-head { font-weight: 600; margin-bottom: 3px; }
  .risk-meta { color: #6b7280; font-size: 11px; margin-bottom: 4px; }
  .sev { font-size: 10px; letter-spacing: 0.08em; padding: 1px 6px; border-radius: 4px; background: #f3f4f6; margin-right: 6px; }
  .risk p, .phase p { margin: 3px 0; }
  .phase { border: 1px solid #e5e7eb; border-radius: 6px; padding: 10px 13px; margin-bottom: 10px; page-break-inside: avoid; }
  .phase ul { margin: 4px 0 6px; padding-left: 18px; }
  .muted { color: #6b7280; }
  .kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-top: 8px; }
  .kpi { border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px 12px; }
  .kpi .v { font-size: 20px; font-weight: 600; letter-spacing: -0.5px; }
  .kpi .l { font-size: 10px; text-transform: uppercase; letter-spacing: 0.07em; color: #6b7280; }
  .disclaimer { background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 10px 13px; }
  .disclaimer li { margin-bottom: 4px; }
  footer { margin-top: 26px; border-top: 1px solid #e5e7eb; padding-top: 9px; color: #6b7280; font-size: 10.5px; }
  @media print { body { padding: 0; } }
</style>
</head>
<body>
  <h1>${escapeHtml(bundle.meta.title)}</h1>
  <p class="sub">InfraCloud · Intelligent Infrastructure. Smarter Cloud Migration.</p>

  <div class="meta">
    <div><span>Organisation</span><span>${escapeHtml(bundle.meta.organisation)}</span></div>
    <div><span>Account</span><span>${escapeHtml(bundle.meta.accountLabel)}</span></div>
    <div><span>AWS account id</span><span>${escapeHtml(bundle.meta.accountId ?? "not verified")}</span></div>
    <div><span>Regions</span><span>${escapeHtml(bundle.meta.regions.join(", ") || "—")}</span></div>
    <div><span>Discovery scan</span><span>${escapeHtml(bundle.meta.discoveryScannedAt ?? "—")}</span></div>
    <div><span>Report generated</span><span>${escapeHtml(bundle.meta.generatedAt)}</span></div>
  </div>

  <div class="kpis">
    <div class="kpi"><div class="v">${bundle.inventory.summary.total}</div><div class="l">Resources discovered</div></div>
    <div class="kpi"><div class="v">${bundle.readiness ? `${bundle.readiness.score}` : "—"}</div><div class="l">Readiness score</div></div>
    <div class="kpi"><div class="v">${bundle.risks?.risks.length ?? 0}</div><div class="l">Risks raised</div></div>
    <div class="kpi"><div class="v">${bundle.cost ? `$${bundle.cost.monthlyUsd.toFixed(0)}` : "—"}</div><div class="l">Est. monthly (list)</div></div>
  </div>

  <h2>1. Inventory summary</h2>
  <table>
    <thead><tr><th>Resource id</th><th>Type</th><th>Region</th><th>State</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>

  <h2>2. Discovery coverage</h2>
  <table>
    <thead><tr><th>Service</th><th>Region</th><th>Status</th><th>Count</th><th>Detail</th></tr></thead>
    <tbody>${scanRows}</tbody>
  </table>

  <h2>3. Cost estimate</h2>
  ${
    costRows
      ? `<table>
    <thead><tr><th>Resource</th><th>Component</th><th>Region</th><th class="num">Quantity</th><th class="num">Unit USD</th><th class="num">Monthly USD</th></tr></thead>
    <tbody>${costRows}</tbody>
  </table>
  <div class="disclaimer"><ul>${(bundle.cost?.assumptions ?? []).map((a) => `<li>${escapeHtml(a)}</li>`).join("")}</ul></div>`
      : `<p class="muted">No priced components are available for this account.</p>`
  }

  <h2>4. Migration readiness</h2>
  ${
    bundle.readiness
      ? `<p><strong>Score ${bundle.readiness.score}/100 (${escapeHtml(bundle.readiness.band)})</strong></p>
  ${bundle.readiness.factors
    .map(
      (factor) => `<div class="risk sev-medium">
    <div class="risk-head">${escapeHtml(factor.name)} <span class="sev">−${factor.impact}</span></div>
    <p>${escapeHtml(factor.reason)}</p>
    <p class="risk-meta">${escapeHtml(factor.evidence.join(" · "))}</p>
  </div>`,
    )
    .join("")}
  <h3>Information gaps</h3>
  <ul>${bundle.readiness.gaps.map((gap) => `<li><strong>${escapeHtml(gap.area)}:</strong> ${escapeHtml(gap.description)}</li>`).join("")}</ul>`
      : `<p class="muted">No readiness assessment is available.</p>`
  }

  <h2>5. Risk register</h2>
  ${riskBlocks || '<p class="muted">No risks were raised by the detection rules.</p>'}

  <h2>6. Migration plan</h2>
  ${phaseBlocks || '<p class="muted">No migration plan is available.</p>'}

  <h2>7. Limitations and disclaimers</h2>
  <div class="disclaimer"><ul>${bundle.disclaimers.map((d) => `<li>${escapeHtml(d)}</li>`).join("")}</ul></div>

  <footer>Generated by InfraCloud — Intelligent Infrastructure. Smarter Cloud Migration.</footer>
</body>
</html>`;
}
