import { NextResponse } from "next/server";

import { providerFor } from "@/lib/aws/discovery";
import { store } from "@/lib/store/memory";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Context) {
  const { id } = await params;
  const account = store.getAccount(id);
  if (!account) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  let verification;
  try {
    verification = await providerFor(account).testConnection();
  } catch (error) {
    verification = {
      ok: false,
      checkedAt: new Date().toISOString(),
      checks: [
        {
          name: "sts:GetCallerIdentity",
          status: "fail" as const,
          detail: error instanceof Error ? error.message : "Unknown error",
        },
      ],
    };
  }

  account.status = verification.ok ? "connected" : "error";
  account.lastTestedAt = verification.checkedAt;
  account.lastTestSummary = verification.ok
    ? "Connection verified."
    : "Connection test failed.";
  store.saveAccount(account);
  store.addAudit({
    organizationId: account.organizationId,
    actor: "operator",
    action: "account.connection_tested",
    target: id,
    detail: verification.ok ? "ok" : "failed",
  });

  return NextResponse.json({ verification });
}
