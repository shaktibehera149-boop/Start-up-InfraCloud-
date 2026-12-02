import { NextResponse } from "next/server";

import {
  buildReport,
  reportToCsv,
  reportToCsvCosts,
  reportToCsvRisks,
  reportToText,
} from "@/lib/reports/builder";
import { printHtml } from "@/lib/reports/print";
import { computeReadiness } from "@/lib/intelligence/readiness";
import { computeRisks } from "@/lib/intelligence/risks";
import { buildMigrationPlan } from "@/lib/intelligence/planner";
import { store } from "@/lib/store/memory";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const format = (url.searchParams.get("format") ?? "json").toLowerCase();

  const accounts = store.listAccounts();
  const account = accounts[0];
  const snapshot = account ? store.latestSnapshot(account.id) : undefined;

  if (!account || !snapshot) {
    return NextResponse.json(
      { error: "No discovery snapshot available", report: null },
      { status: 404 },
    );
  }

  const job = store.listJobs().find((entry) => entry.id === snapshot.jobId);
  const scans = job?.scans ?? [];

  const readiness = computeReadiness({
    resources: snapshot.resources,
    scans,
    requestedServices: account.services,
    regions: account.regions,
  });

  const risks = computeRisks({
    resources: snapshot.resources,
    scans,
    requestedServices: account.services,
  });

  const plan = buildMigrationPlan({
    resources: snapshot.resources,
    relations: snapshot.relations.map((relation) => ({
      sourceId: relation.sourceId,
      targetId: relation.targetId,
      label: relation.label,
      inferred: relation.inferred,
    })),
  });

  const bundle = buildReport({
    accountLabel: account.label,
    accountId: account.accountId,
    resources: snapshot.resources,
    scans,
    readiness: {
      score: readiness.score,
      band: readiness.band,
      factors: readiness.factors,
      gaps: readiness.gaps,
    },
    risks,
    plan,
    cost: null,
    discoveryScannedAt: snapshot.scannedAt,
  });

  if (format === "csv") {
    return new NextResponse(reportToCsv(bundle), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="infracloud-inventory-${account.id}.csv"`,
      },
    });
  }

  if (format === "csv-risks") {
    return new NextResponse(reportToCsvRisks(bundle), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="infracloud-risks-${account.id}.csv"`,
      },
    });
  }

  if (format === "csv-costs") {
    return new NextResponse(reportToCsvCosts(bundle), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="infracloud-costs-${account.id}.csv"`,
      },
    });
  }

  if (format === "print-html") {
    return new NextResponse(printHtml(bundle), {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": `inline; filename="infracloud-report-${account.id}.html"`,
      },
    });
  }

  if (format === "text" || format === "print") {
    return new NextResponse(reportToText(bundle), {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `inline; filename="infracloud-report-${account.id}.txt"`,
      },
    });
  }

  return NextResponse.json({ report: bundle });
}
