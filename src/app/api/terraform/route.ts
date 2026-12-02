import { NextResponse } from "next/server";

import { generateTerraform } from "@/lib/terraform/generator";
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
    .filter((snapshot) => snapshot !== undefined)[0];

  if (!snapshot) {
    return NextResponse.json(
      { error: "No discovery snapshot available", bundle: null },
      { status: 404 },
    );
  }

  const bundle = generateTerraform(snapshot.resources);
  return NextResponse.json({ bundle, scannedAt: snapshot.scannedAt });
}
