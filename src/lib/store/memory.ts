import type {
  AuditLogEntry,
  CloudAccount,
  DiscoveryJob,
  DiscoverySnapshot,
} from "./types";

/**
 * Development-time store. It is deliberately an in-process implementation so
 * the product can be run with zero external services. The interface is the
 * seam where a Postgres/Drizzle implementation will be plugged in (tenant
 * scoped) without changing any call site.
 */
type StoreState = {
  accounts: CloudAccount[];
  jobs: DiscoveryJob[];
  snapshots: DiscoverySnapshot[];
  audit: AuditLogEntry[];
};

const globalStore = globalThis as unknown as {
  __infracloudStore?: StoreState;
};

function state(): StoreState {
  if (!globalStore.__infracloudStore) {
    globalStore.__infracloudStore = {
      accounts: [],
      jobs: [],
      snapshots: [],
      audit: [],
    };
  }
  return globalStore.__infracloudStore;
}

export const DEFAULT_ORGANIZATION_ID = "org_local_dev";

export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export const store = {
  listAccounts(organizationId = DEFAULT_ORGANIZATION_ID): CloudAccount[] {
    return state().accounts.filter((a) => a.organizationId === organizationId);
  },

  getAccount(id: string): CloudAccount | undefined {
    return state().accounts.find((a) => a.id === id);
  },

  saveAccount(account: CloudAccount): CloudAccount {
    const existing = state().accounts.findIndex((a) => a.id === account.id);
    if (existing >= 0) state().accounts[existing] = account;
    else state().accounts.push(account);
    return account;
  },

  deleteAccount(id: string): boolean {
    const before = state().accounts.length;
    state().accounts = state().accounts.filter((a) => a.id !== id);
    state().snapshots = state().snapshots.filter((s) => s.accountId !== id);
    return state().accounts.length < before;
  },

  listJobs(organizationId = DEFAULT_ORGANIZATION_ID): DiscoveryJob[] {
    return state()
      .jobs.filter((j) => j.organizationId === organizationId)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  },

  getJob(id: string): DiscoveryJob | undefined {
    return state().jobs.find((j) => j.id === id);
  },

  saveJob(job: DiscoveryJob): DiscoveryJob {
    const existing = state().jobs.findIndex((j) => j.id === job.id);
    if (existing >= 0) state().jobs[existing] = job;
    else state().jobs.push(job);
    return job;
  },

  saveSnapshot(snapshot: DiscoverySnapshot): DiscoverySnapshot {
    state().snapshots = state().snapshots.filter(
      (s) => !(s.accountId === snapshot.accountId && s.jobId === snapshot.jobId),
    );
    state().snapshots.push(snapshot);
    return snapshot;
  },

  listSnapshots(accountId: string): DiscoverySnapshot[] {
    return state()
      .snapshots.filter((s) => s.accountId === accountId)
      .sort((a, b) => a.scannedAt.localeCompare(b.scannedAt));
  },

  latestSnapshot(accountId: string): DiscoverySnapshot | undefined {
    return state()
      .snapshots.filter((s) => s.accountId === accountId)
      .sort((a, b) => b.scannedAt.localeCompare(a.scannedAt))[0];
  },

  addAudit(entry: Omit<AuditLogEntry, "id" | "createdAt">): AuditLogEntry {
    const full: AuditLogEntry = {
      ...entry,
      id: newId("aud"),
      createdAt: new Date().toISOString(),
    };
    state().audit.push(full);
    return full;
  },

  listAudit(organizationId = DEFAULT_ORGANIZATION_ID): AuditLogEntry[] {
    return state()
      .audit.filter((a) => a.organizationId === organizationId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
};
