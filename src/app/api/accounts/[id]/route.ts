import { NextResponse } from "next/server";

import { store } from "@/lib/store/memory";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  const account = store.getAccount(id);
  if (!account) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }
  const safe = { ...account, encryptedCredentials: undefined };
  const snapshot = store.latestSnapshot(id);
  return NextResponse.json({
    account: safe,
    lastJob: store.listJobs().find((job) => job.accountId === id) ?? null,
    resourceCount: snapshot?.resources.length ?? 0,
    scannedAt: snapshot?.scannedAt ?? null,
  });
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  const account = store.getAccount(id);
  if (!account) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }
  store.deleteAccount(id);
  store.addAudit({
    organizationId: account.organizationId,
    actor: "operator",
    action: "account.disconnected",
    target: id,
    detail: account.label,
  });
  return NextResponse.json({ disconnected: true });
}
