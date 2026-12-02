"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ScanSearch,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { PageIntro } from "@/components/shell/topbar";
import { EmptyState, Notice, Panel, StatusPill } from "@/components/infra/ui";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import type { DiscoveredResource, ResourceRelation } from "@/lib/aws/types";

type Account = {
  id: string;
  label: string;
  status: string;
  regions: string[];
  services: string[];
};

type Snapshot = {
  accountId: string;
  accountLabel: string;
  scannedAt: string;
  resources: DiscoveredResource[];
  relations: ResourceRelation[];
};

type Job = {
  id: string;
  accountId: string;
  status: string;
  startedAt: string;
  finishedAt?: string;
  resourceCount: number;
  regions: string[];
  scans: {
    service: string;
    region: string;
    status: string;
    resourceCount: number;
    message: string;
  }[];
};

export default function DiscoveryPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState("all");
  const [region, setRegion] = useState("all");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    const [accountsRes, jobsRes, snapRes] = await Promise.all([
      fetch("/api/accounts").then((r) => r.json()),
      fetch("/api/discovery/jobs").then((r) => r.json()),
      fetch("/api/discovery/resources").then((r) => r.json()),
    ]);
    setAccounts(accountsRes.accounts ?? []);
    setJobs(jobsRes.jobs ?? []);
    setSnapshots(snapRes.snapshots ?? []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/accounts").then((r) => r.json()),
      fetch("/api/discovery/jobs").then((r) => r.json()),
      fetch("/api/discovery/resources").then((r) => r.json()),
    ])
      .then(([accountsRes, jobsRes, snapRes]) => {
        if (cancelled) return;
        setAccounts(accountsRes.accounts ?? []);
        setJobs(jobsRes.jobs ?? []);
        setSnapshots(snapRes.snapshots ?? []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function runDiscovery(accountId: string) {
    setBusy(accountId);
    try {
      const res = await fetch(`/api/accounts/${accountId}/discover`, {
        method: "POST",
      });
      const data = await res.json();
      if (data.job?.status === "completed") {
        toast.success(
          `Discovery complete — ${data.resourceCount} resources, ${data.relationCount} relationships`,
        );
      } else {
        toast.error(`Discovery ${data.job?.status ?? "failed"}`);
      }
      await load();
    } finally {
      setBusy(null);
    }
  }

  const allResources = useMemo(
    () => snapshots.flatMap((snapshot) => snapshot.resources),
    [snapshots],
  );
  const allRelations = useMemo(
    () => snapshots.flatMap((snapshot) => snapshot.relations),
    [snapshots],
  );

  const types = useMemo(
    () => [...new Set(allResources.map((resource) => resource.type))].sort(),
    [allResources],
  );
  const regions = useMemo(
    () => [...new Set(allResources.map((resource) => resource.region))].sort(),
    [allResources],
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return allResources.filter((resource) => {
      if (type !== "all" && resource.type !== type) return false;
      if (region !== "all" && resource.region !== region) return false;
      if (!query) return true;
      return (
        resource.id.toLowerCase().includes(query) ||
        resource.name.toLowerCase().includes(query) ||
        String(resource.attributes.instanceType ?? "")
          .toLowerCase()
          .includes(query) ||
        String(resource.attributes.engine ?? "").toLowerCase().includes(query)
      );
    });
  }, [allResources, type, region, search]);

  const latestJob = jobs[0];

  return (
    <>
      <PageIntro
        title="Infrastructure discovery"
        description="Read-only inventory of EC2, S3 and RDS resources. Every scan reports its own status so you always know whether a number is complete, partial, denied or failed."
      >
        <Button
          size="sm"
          variant="outline"
          onClick={() => load()}
          disabled={accounts.length === 0}
        >
          <RefreshCw className="mr-1.5 h-4 w-4" /> Refresh
        </Button>
      </PageIntro>

      {loading ? (
        <div className="mb-4 flex items-center gap-2 text-[13px] text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading discovery state…
        </div>
      ) : null}

      {accounts.length === 0 ? (
        <Notice tone="warn" title="No account connected">
          Discovery needs a verified AWS account. Connect one from the Cloud
          Accounts page to start inventorying resources.
        </Notice>
      ) : null}

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <Panel
          title="Scan control"
          description="Each run is recorded with timestamps, region coverage and per-service outcomes."
        >
          <ul className="space-y-3">
            {accounts.map((account) => (
              <li
                key={account.id}
                className="rounded-xl border border-border/60 bg-background/35 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[13px] font-medium">{account.label}</div>
                  <StatusPill
                    status={account.status === "connected" ? "ok" : "error"}
                    label={account.status}
                  />
                </div>
                <div className="mt-1 text-[11.5px] text-muted-foreground">
                  {account.regions.join(", ")} · {account.services.join(", ").toUpperCase()}
                </div>
                <Button
                  size="sm"
                  className="mt-3 w-full"
                  disabled={busy === account.id}
                  onClick={() => runDiscovery(account.id)}
                >
                  {busy === account.id ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ScanSearch className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Run discovery
                </Button>
              </li>
            ))}
          </ul>

          {latestJob ? (
            <div className="mt-5">
              <h4 className="text-[12px] font-medium uppercase tracking-wider text-muted-foreground">
                Latest coverage
              </h4>
              <ul className="mt-2 space-y-1.5">
                {latestJob.scans.map((scan) => {
                  const Icon =
                    scan.status === "ok"
                      ? CheckCircle2
                      : scan.status === "access_denied"
                        ? XCircle
                        : AlertTriangle;
                  const color =
                    scan.status === "ok"
                      ? "text-emerald-400"
                      : scan.status === "access_denied"
                        ? "text-red-400"
                        : "text-amber-300";
                  return (
                    <li
                      key={`${scan.service}-${scan.region}`}
                      className="flex items-start gap-2 rounded-lg border border-border/50 bg-background/30 px-2.5 py-2 text-[11.5px]"
                    >
                      <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${color}`} />
                      <div>
                        <div className="font-mono">
                          {scan.service}/{scan.region} · {scan.status}
                        </div>
                        <div className="text-muted-foreground/80">{scan.message}</div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </Panel>

        <Panel
          title="Discovered inventory"
          description="Only resources actually returned by the AWS APIs are listed here."
          action={
            <span className="text-[11.5px] tabular-nums text-muted-foreground">
              {filtered.length} / {allResources.length} resources ·{" "}
              {allRelations.length} relationships
            </span>
          }
        >
          <div className="mb-4 flex flex-wrap gap-2">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by id, name, instance type or engine"
              className="h-9 min-w-[220px] flex-1"
            />
            <Select value={type} onValueChange={setType}>
              <SelectTrigger className="h-9 w-[190px]">
                <SelectValue placeholder="Resource type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                {types.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={region} onValueChange={setRegion}>
              <SelectTrigger className="h-9 w-[170px]">
                <SelectValue placeholder="Region" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All regions</SelectItem>
                {regions.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={ScanSearch}
              title="Nothing discovered yet"
              description="Run a discovery job to collect the account inventory. The table stays empty until real API responses arrive."
            />
          ) : (
            <div className="max-h-[520px] overflow-auto scrollbar-thin">
              <table className="w-full text-left text-[12.5px]">
                <thead className="sticky top-0 z-10 bg-card/95 text-[11px] uppercase tracking-wider text-muted-foreground backdrop-blur">
                  <tr>
                    <th className="py-2 pr-4">Resource</th>
                    <th className="py-2 pr-4">Type</th>
                    <th className="py-2 pr-4">Region</th>
                    <th className="py-2 pr-4">State</th>
                    <th className="py-2">Key attributes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {filtered.map((resource) => (
                    <tr key={`${resource.provider}-${resource.id}-${resource.type}`}>
                      <td className="py-2 pr-4 font-mono text-[11.5px]">
                        {resource.id}
                      </td>
                      <td className="py-2 pr-4 text-muted-foreground">
                        {resource.type}
                      </td>
                      <td className="py-2 pr-4 text-muted-foreground">
                        {resource.region}
                      </td>
                      <td className="py-2 pr-4">
                        {resource.state ?? "—"}
                      </td>
                      <td className="py-2 font-mono text-[11px] text-muted-foreground/90">
                        {summarize(resource)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}

function summarize(resource: DiscoveredResource): string {
  const attrs = resource.attributes as Record<string, unknown>;
  const parts: string[] = [];
  if (attrs.instanceType) parts.push(String(attrs.instanceType));
  if (attrs.sizeGiB) parts.push(`${attrs.sizeGiB}GiB ${attrs.volumeType ?? ""}`.trim());
  if (attrs.engine) parts.push(`${attrs.engine} ${attrs.engineVersion ?? ""}`.trim());
  if (attrs.allocatedStorageGiB)
    parts.push(`${attrs.allocatedStorageGiB}GiB ${attrs.storageType ?? ""}`.trim());
  if (attrs.multiAz !== undefined) parts.push(`MultiAZ=${attrs.multiAz}`);
  if (attrs.cidrBlock) parts.push(String(attrs.cidrBlock));
  if (attrs.availabilityZone) parts.push(String(attrs.availabilityZone));
  if (attrs.encrypted !== undefined) parts.push(`encrypted=${attrs.encrypted}`);
  return parts.join(" · ");
}
