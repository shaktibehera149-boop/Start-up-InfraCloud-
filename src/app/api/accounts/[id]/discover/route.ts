import { NextResponse } from "next/server";

import { runDiscovery } from "@/lib/aws/discovery";
import { store } from "@/lib/store/memory";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Context) {
  const { id } = await params;
  const account = store.getAccount(id);
  if (!account) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  const job = await runDiscovery(account);
  const snapshot = store.latestSnapshot(id);

  return NextResponse.json({
    job,
    resourceCount: snapshot?.resources.length ?? 0,
    relationCount: snapshot?.relations.length ?? 0,
    scannedAt: snapshot?.scannedAt ?? null,
  });
}
