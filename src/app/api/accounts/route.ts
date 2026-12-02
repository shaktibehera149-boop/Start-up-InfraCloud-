import { NextResponse } from "next/server";
import { z } from "zod";

import { providerFor } from "@/lib/aws/discovery";
import { encryptSecret } from "@/lib/aws/crypto";
import { isAwsRegion, AWS_REGIONS } from "@/lib/aws/regions";
import { store, newId, DEFAULT_ORGANIZATION_ID } from "@/lib/store/memory";
import type { CloudAccount } from "@/lib/store/types";

export const runtime = "nodejs";

const connectSchema = z
  .object({
    label: z.string().min(2).max(80),
    mode: z.enum(["profile", "env", "role", "static"]),
    profile: z.string().max(120).optional(),
    roleArn: z.string().max(200).optional(),
    externalId: z.string().max(200).optional(),
    accessKeyId: z.string().max(128).optional(),
    secretAccessKey: z.string().max(256).optional(),
    regions: z.array(z.string()).min(1).max(30),
    services: z.array(z.enum(["ec2", "s3", "rds"])).min(1),
  })
  .superRefine((value, ctx) => {
    if (value.mode === "profile" && !value.profile) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["profile"],
        message: "A local AWS CLI profile name is required in profile mode.",
      });
    }
    if (value.mode === "role" && !value.roleArn) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["roleArn"],
        message: "A role ARN is required in role mode.",
      });
    }
    if (value.mode === "static" && (!value.accessKeyId || !value.secretAccessKey)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["accessKeyId"],
        message: "Access key id and secret access key are required in static mode.",
      });
    }
    for (const region of value.regions) {
      if (!isAwsRegion(region)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["regions"],
          message: `Unsupported region: ${region}. Known regions: ${AWS_REGIONS.join(", ")}`,
        });
      }
    }
  });

export async function GET() {
  const accounts = store.listAccounts().map((account) => ({
    ...account,
    encryptedCredentials: undefined,
  }));
  return NextResponse.json({ accounts });
}

export async function POST(request: Request) {
  const parsed = connectSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const input = parsed.data;

  const account: CloudAccount = {
    id: newId("acct"),
    organizationId: DEFAULT_ORGANIZATION_ID,
    provider: "aws",
    label: input.label,
    status: "pending",
    regions: input.regions,
    services: input.services,
    credentialMode: input.mode,
    profile: input.profile,
    roleArn: input.roleArn,
    externalId: input.externalId,
    encryptedCredentials:
      input.mode === "static"
        ? encryptSecret(
            JSON.stringify({
              accessKeyId: input.accessKeyId,
              secretAccessKey: input.secretAccessKey,
            }),
          )
        : undefined,
    createdAt: new Date().toISOString(),
  };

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
  account.accountId = verification.identity?.accountId;
  account.accountArn = verification.identity?.arn;
  account.lastTestedAt = verification.checkedAt;
  account.lastTestSummary = verification.ok
    ? "Identity verified and read-only discovery APIs reachable."
    : "Credential verification failed.";
  if (verification.ok) account.connectedAt = new Date().toISOString();

  store.saveAccount(account);
  store.addAudit({
    organizationId: account.organizationId,
    actor: "operator",
    action: "account.connected",
    target: account.id,
    detail: `mode=${input.mode}, account=${account.accountId ?? "unverified"}`,
  });

  const safeAccount = { ...account, encryptedCredentials: undefined };
  return NextResponse.json(
    { account: safeAccount, verification },
    { status: verification.ok ? 201 : 201 },
  );
}
