import { NextResponse } from "next/server";

import { createPricingResolver, estimateCosts } from "@/lib/cost/estimator";
import { PricingService } from "@/lib/cost/pricing-service";
import { store } from "@/lib/store/memory";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const accountId = url.searchParams.get("accountId");

  const accounts = accountId
    ? [store.getAccount(accountId)].filter((a) => a !== undefined)
    : store.listAccounts();

  const snapshot = accounts
    .map((account) => store.latestSnapshot(account!.id))
    .filter((s) => s !== undefined)[0];

  if (!snapshot) {
    return NextResponse.json(
      { error: "No discovery snapshot available", estimate: null },
      { status: 404 },
    );
  }

  const resolver = createPricingResolver(new PricingService());
  try {
    const estimate = await estimateCosts(snapshot.resources, resolver);
    return NextResponse.json({ estimate, scannedAt: snapshot.scannedAt });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "The AWS Price List API could not be reached",
        estimate: null,
      },
      { status: 502 },
    );
  }
}
