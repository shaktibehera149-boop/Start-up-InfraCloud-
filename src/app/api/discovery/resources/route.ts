import { NextResponse } from "next/server";

import { store } from "@/lib/store/memory";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const accountId = url.searchParams.get("accountId");
  const type = url.searchParams.get("type");
  const region = url.searchParams.get("region");

  const accounts = accountId
    ? [store.getAccount(accountId)].filter(Boolean)
    : store.listAccounts();

  const snapshots = accounts
    .map((account) => {
      if (!account) return null;
      const snapshot = store.latestSnapshot(account.id);
      if (!snapshot) return null;
      const resources = snapshot.resources.filter(
        (resource) =>
          (!type || resource.type === type) &&
          (!region || resource.region === region),
      );
      return {
        accountId: account.id,
        accountLabel: account.label,
        scannedAt: snapshot.scannedAt,
        resources,
        relations: snapshot.relations,
      };
    })
    .filter(Boolean);

  return NextResponse.json({ snapshots });
}
