"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Plug,
  PlugZap,
  RefreshCw,
  ScanSearch,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { PageIntro } from "@/components/shell/topbar";
import { Notice, Panel, StatusPill } from "@/components/infra/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AWS_REGIONS } from "@/lib/aws/regions";

type Account = {
  id: string;
  label: string;
  provider: string;
  accountId?: string;
  accountArn?: string;
  status: string;
  regions: string[];
  services: string[];
  credentialMode: string;
  profile?: string;
  roleArn?: string;
  lastTestedAt?: string;
  lastTestSummary?: string;
  createdAt: string;
};

type Verification = {
  ok: boolean;
  checkedAt: string;
  checks: { name: string; status: string; detail: string }[];
};

const SERVICES = [
  { id: "ec2", label: "EC2 / VPC (instances, volumes, network)" },
  { id: "s3", label: "S3 (buckets)" },
  { id: "rds", label: "RDS (databases)" },
];

export default function AccountsPage() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [verification, setVerification] = useState<Verification | null>(null);
  const [issues, setIssues] = useState<string[]>([]);

  const [label, setLabel] = useState("");
  const [mode, setMode] = useState<"profile" | "env" | "role" | "static">("profile");
  const [profile, setProfile] = useState("");
  const [roleArn, setRoleArn] = useState("");
  const [externalId, setExternalId] = useState("");
  const [accessKeyId, setAccessKeyId] = useState("");
  const [secretAccessKey, setSecretAccessKey] = useState("");
  const [regions, setRegions] = useState<string[]>(["us-east-1"]);
  const [services, setServices] = useState<string[]>(["ec2", "s3", "rds"]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/accounts");
      const data = await res.json();
      setAccounts(data.accounts ?? []);
    } catch {
      setAccounts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/accounts")
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) setAccounts(data.accounts ?? []);
      })
      .catch(() => {
        if (!cancelled) setAccounts([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function toggle(list: string[], value: string, setter: (v: string[]) => void) {
    setter(
      list.includes(value) ? list.filter((item) => item !== value) : [...list, value],
    );
  }

  async function connect(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setVerification(null);
    setIssues([]);
    try {
      const res = await fetch("/api/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label,
          mode,
          profile: mode === "profile" ? profile : undefined,
          roleArn: mode === "role" ? roleArn : undefined,
          externalId: mode === "role" ? externalId : undefined,
          accessKeyId: mode === "static" ? accessKeyId : undefined,
          secretAccessKey: mode === "static" ? secretAccessKey : undefined,
          regions,
          services,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const flat = data.issues?.fieldErrors
          ? Object.values(data.issues.fieldErrors).flat().filter(Boolean)
          : [data.error ?? "Connection failed"];
        setIssues(flat as string[]);
        toast.error("Account could not be connected");
        return;
      }
      setVerification(data.verification);
      toast.success(
        data.verification.ok
          ? "AWS identity verified"
          : "Account saved, verification failed",
      );
      await load();
      router.refresh();
    } catch {
      setIssues(["The API could not be reached."]);
    } finally {
      setSubmitting(false);
    }
  }

  async function testAccount(id: string) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/accounts/${id}/test`, { method: "POST" });
      const data = await res.json();
      setVerification(data.verification);
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function discover(id: string) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/accounts/${id}/discover`, { method: "POST" });
      const data = await res.json();
      if (data.job?.status === "completed") {
        toast.success(`Discovery complete — ${data.resourceCount} resources`);
      } else {
        toast.error(`Discovery ${data.job?.status ?? "failed"}`);
      }
      await load();
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function disconnect(id: string) {
    setBusyId(id);
    try {
      await fetch(`/api/accounts/${id}`, { method: "DELETE" });
      toast.success("Account disconnected");
      await load();
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <PageIntro
        title="Cloud accounts"
        description="Register AWS accounts with read-only credentials. InfraCloud verifies the caller identity with STS before storing anything, and never returns your secret material to the browser."
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <Panel
          title="Registered accounts"
          description="Every account is verified against sts:GetCallerIdentity and stored without plaintext secrets."
        >
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-[13px] text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading accounts…
            </div>
          ) : accounts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/80 px-6 py-10 text-center">
              <Plug className="mx-auto h-6 w-6 text-brand-blue" />
              <p className="mt-3 text-[13px] font-medium">No accounts connected</p>
              <p className="mt-1 text-[12px] text-muted-foreground">
                Use the form to register your first AWS account.
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {accounts.map((account) => (
                <li
                  key={account.id}
                  className="rounded-xl border border-border/60 bg-background/35 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[14px] font-medium">
                          {account.label}
                        </span>
                        <StatusPill
                          status={
                            account.status === "connected"
                              ? "ok"
                              : account.status === "error"
                                ? "error"
                                : "idle"
                          }
                          label={account.status}
                        />
                      </div>
                      <div className="mt-1 font-mono text-[11.5px] text-muted-foreground">
                        {account.accountId ?? "identity not verified"} ·{" "}
                        {account.credentialMode.toUpperCase()} ·{" "}
                        {account.regions.join(", ")}
                      </div>
                      {account.lastTestSummary ? (
                        <div className="mt-1 text-[11.5px] text-muted-foreground/80">
                          {account.lastTestSummary}
                          {account.lastTestedAt
                            ? ` · ${new Date(account.lastTestedAt).toLocaleString()}`
                            : ""}
                        </div>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === account.id}
                        onClick={() => testAccount(account.id)}
                      >
                        {busyId === account.id ? (
                          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        Test
                      </Button>
                      <Button
                        size="sm"
                        disabled={busyId === account.id}
                        onClick={() => discover(account.id)}
                      >
                        {busyId === account.id ? (
                          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ScanSearch className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        Discover
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busyId === account.id}
                        onClick={() => disconnect(account.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Add AWS account"
          description="Choose a credential mode. Local development uses an AWS CLI profile so no long-lived keys are typed into the UI."
        >
          <form onSubmit={connect} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="label">Account label</Label>
              <Input
                id="label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Production AWS"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Credential mode</Label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["profile", "CLI profile"],
                    ["env", "Environment"],
                    ["role", "Assume role"],
                    ["static", "Access key"],
                  ] as const
                ).map(([value, text]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setMode(value)}
                    className={`rounded-lg border px-3 py-2 text-[12.5px] transition-colors ${
                      mode === value
                        ? "border-brand-blue/60 bg-brand-blue/12 text-foreground"
                        : "border-border/70 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {text}
                  </button>
                ))}
              </div>
            </div>

            {mode === "profile" ? (
              <div className="space-y-1.5">
                <Label htmlFor="profile">AWS CLI profile name</Label>
                <Input
                  id="profile"
                  value={profile}
                  onChange={(e) => setProfile(e.target.value)}
                  placeholder="infracloud-dev"
                />
                <p className="text-[11px] text-muted-foreground">
                  Create it with{" "}
                  <code className="font-mono">aws configure --profile infracloud-dev</code>
                </p>
              </div>
            ) : null}

            {mode === "env" ? (
              <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                Uses the standard AWS credential chain (AWS_ACCESS_KEY_ID,
                AWS_PROFILE, instance role). The server process must be able to
                read them.
              </p>
            ) : null}

            {mode === "role" ? (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="roleArn">Role ARN</Label>
                  <Input
                    id="roleArn"
                    value={roleArn}
                    onChange={(e) => setRoleArn(e.target.value)}
                    placeholder="arn:aws:iam::123456789012:role/InfraCloudReadOnly"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="externalId">External ID (optional)</Label>
                  <Input
                    id="externalId"
                    value={externalId}
                    onChange={(e) => setExternalId(e.target.value)}
                  />
                </div>
              </>
            ) : null}

            {mode === "static" ? (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="accessKeyId">Access key ID</Label>
                  <Input
                    id="accessKeyId"
                    value={accessKeyId}
                    onChange={(e) => setAccessKeyId(e.target.value)}
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="secretAccessKey">Secret access key</Label>
                  <Input
                    id="secretAccessKey"
                    type="password"
                    value={secretAccessKey}
                    onChange={(e) => setSecretAccessKey(e.target.value)}
                    autoComplete="off"
                  />
                </div>
                <Notice tone="warn" title="Stored encrypted, never returned">
                  Static keys are encrypted with AES-256-GCM using
                  INFRACLOUD_ENCRYPTION_KEY before they touch the database and are
                  never sent back to the browser. Prefer a CLI profile or assume
                  role for local work.
                </Notice>
              </>
            ) : null}

            <div className="space-y-1.5">
              <Label>Regions</Label>
              <div className="grid max-h-40 grid-cols-2 gap-1.5 overflow-y-auto rounded-lg border border-border/70 p-2 scrollbar-thin">
                {AWS_REGIONS.map((region) => (
                  <label
                    key={region}
                    className="flex items-center gap-2 rounded-md px-1.5 py-1 text-[12px] hover:bg-accent/30"
                  >
                    <input
                      type="checkbox"
                      checked={regions.includes(region)}
                      onChange={() => toggle(regions, region, setRegions)}
                      className="h-3.5 w-3.5 accent-[var(--brand-blue)]"
                    />
                    {region}
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Services to discover</Label>
              <div className="space-y-1.5">
                {SERVICES.map((service) => (
                  <label
                    key={service.id}
                    className="flex items-center gap-2 text-[12px]"
                  >
                    <input
                      type="checkbox"
                      checked={services.includes(service.id)}
                      onChange={() => toggle(services, service.id, setServices)}
                      className="h-3.5 w-3.5 accent-[var(--brand-blue)]"
                    />
                    {service.label}
                  </label>
                ))}
              </div>
            </div>

            {issues.length > 0 ? (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-[12px] text-red-200">
                <div className="flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="h-3.5 w-3.5" /> Connection rejected
                </div>
                <ul className="mt-1 list-disc pl-5">
                  {issues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {verification ? (
              <div className="rounded-lg border border-border/70 bg-background/40 p-3">
                <div className="flex items-center gap-2 text-[12.5px] font-medium">
                  {verification.ok ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-amber-400" />
                  )}
                  Connection test · {new Date(verification.checkedAt).toLocaleString()}
                </div>
                <ul className="mt-2 space-y-1.5">
                  {verification.checks.map((check) => (
                    <li key={check.name} className="text-[11.5px]">
                      <span className="font-mono text-muted-foreground">
                        {check.name}
                      </span>
                      <span
                        className={`ml-2 ${
                          check.status === "pass"
                            ? "text-emerald-400"
                            : check.status === "warn"
                              ? "text-amber-300"
                              : "text-red-400"
                        }`}
                      >
                        {check.status}
                      </span>
                      <div className="text-muted-foreground/80">{check.detail}</div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <Button type="submit" disabled={submitting} className="w-full brand-gradient text-white">
              {submitting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <PlugZap className="mr-2 h-4 w-4" />
              )}
              Verify and connect
            </Button>
          </form>
        </Panel>
      </div>
    </>
  );
}
