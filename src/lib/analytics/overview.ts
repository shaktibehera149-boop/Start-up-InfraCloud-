import { computeReadiness, type ReadinessResult } from "@/lib/intelligence/readiness";
import { store } from "@/lib/store/memory";
import type { CloudAccount, DiscoveryJob } from "@/lib/store/types";
import type { DiscoveredResource } from "@/lib/aws/types";

export type AccountOverview = {
  account: CloudAccount;
  resourceCount: number;
  scannedAt: string | null;
  readiness: ReadinessResult | null;
  counts: Record<string, number>;
  highRiskResourceIds: string[];
};

export type OverviewData = {
  accounts: AccountOverview[];
  totals: {
    accounts: number;
    connectedAccounts: number;
    resources: number;
    ec2: number;
    volumes: number;
    databases: number;
    buckets: number;
    vpcs: number;
    subnets: number;
    securityGroups: number;
    highRisk: number;
  };
  readiness: ReadinessResult | null;
  jobs: DiscoveryJob[];
  generatedAt: string;
};

function countByType(resources: DiscoveredResource[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const resource of resources) {
    counts[resource.type] = (counts[resource.type] ?? 0) + 1;
  }
  return counts;
}

export function buildOverview(): OverviewData {
  const accounts = store.listAccounts();
  const jobs = store.listJobs();

  const accountOverviews: AccountOverview[] = accounts.map((account) => {
    const snapshot = store.latestSnapshot(account.id);
    const resources = snapshot?.resources ?? [];
    const readiness = snapshot
      ? computeReadiness({
          resources,
          scans: jobs.find((job) => job.id === snapshot.jobId)?.scans ?? [],
          requestedServices: account.services,
          regions: account.regions,
        })
      : null;

    const highRiskResourceIds = new Set<string>();
    for (const resource of resources) {
      const attrs = resource.attributes as Record<string, unknown>;
      if (resource.type === "ec2.instance" && attrs.publicIp) {
        highRiskResourceIds.add(resource.id);
      }
      if (resource.type === "ec2.security-group") {
        const rules = attrs.ingressRules as { sources?: string[] }[] | undefined;
        if (
          (rules ?? []).some((rule) =>
            (rule.sources ?? []).some((s) => s === "0.0.0.0/0" || s === "::/0"),
          )
        ) {
          highRiskResourceIds.add(resource.id);
        }
      }
      if (resource.type === "rds.instance" && attrs.publiclyAccessible === true) {
        highRiskResourceIds.add(resource.id);
      }
    }

    return {
      account,
      resourceCount: resources.length,
      scannedAt: snapshot?.scannedAt ?? null,
      readiness,
      counts: countByType(resources),
      highRiskResourceIds: [...highRiskResourceIds],
    };
  });

  const totals = accountOverviews.reduce(
    (acc, item) => {
      acc.accounts += 1;
      if (item.account.status === "connected") acc.connectedAccounts += 1;
      acc.resources += item.resourceCount;
      acc.ec2 += item.counts["ec2.instance"] ?? 0;
      acc.volumes += item.counts["ec2.volume"] ?? 0;
      acc.databases += item.counts["rds.instance"] ?? 0;
      acc.buckets += item.counts["s3.bucket"] ?? 0;
      acc.vpcs += item.counts["ec2.vpc"] ?? 0;
      acc.subnets += item.counts["ec2.subnet"] ?? 0;
      acc.securityGroups += item.counts["ec2.security-group"] ?? 0;
      acc.highRisk += item.highRiskResourceIds.length;
      return acc;
    },
    {
      accounts: 0,
      connectedAccounts: 0,
      resources: 0,
      ec2: 0,
      volumes: 0,
      databases: 0,
      buckets: 0,
      vpcs: 0,
      subnets: 0,
      securityGroups: 0,
      highRisk: 0,
    },
  );

  const readiness =
    accountOverviews.length === 1
      ? accountOverviews[0].readiness
      : accountOverviews.length > 1
        ? computeReadiness({
            resources: accountOverviews.flatMap(
              (item) => store.latestSnapshot(item.account.id)?.resources ?? [],
            ),
            scans: jobs.flatMap((job) => job.scans),
            requestedServices: [...new Set(accounts.flatMap((a) => a.services))],
            regions: [...new Set(accounts.flatMap((a) => a.regions))],
          })
        : null;

  return {
    accounts: accountOverviews,
    totals,
    readiness,
    jobs: jobs.slice(0, 8),
    generatedAt: new Date().toISOString(),
  };
}
