import type { DiscoveredResource, ResourceRelation, ServiceScanResult } from "@/lib/aws/types";

export type AccountStatus = "connected" | "pending" | "error" | "disconnected";

export type CloudAccount = {
  id: string;
  organizationId: string;
  provider: string;
  label: string;
  /** AWS account id once verified. */
  accountId?: string;
  accountArn?: string;
  status: AccountStatus;
  regions: string[];
  services: string[];
  credentialMode: "profile" | "env" | "role" | "static";
  profile?: string;
  roleArn?: string;
  externalId?: string;
  /** Encrypted static credentials (never returned to the client). */
  encryptedCredentials?: unknown;
  lastTestedAt?: string;
  lastTestSummary?: string;
  createdAt: string;
  connectedAt?: string;
};

export type DiscoveryJob = {
  id: string;
  organizationId: string;
  accountId: string;
  status: "running" | "completed" | "failed";
  regions: string[];
  services: string[];
  startedAt: string;
  finishedAt?: string;
  resourceCount: number;
  scans: ServiceScanResult[];
  error?: string;
};

export type DiscoverySnapshot = {
  jobId: string;
  accountId: string;
  resources: DiscoveredResource[];
  relations: ResourceRelation[];
  scannedAt: string;
};

export type AuditLogEntry = {
  id: string;
  organizationId: string;
  actor: string;
  action: string;
  target: string;
  detail?: string;
  createdAt: string;
};
