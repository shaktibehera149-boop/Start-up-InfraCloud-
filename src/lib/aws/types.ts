export const RESOURCE_TYPES = [
  "ec2.instance",
  "ec2.volume",
  "ec2.vpc",
  "ec2.subnet",
  "ec2.security-group",
  "ec2.route-table",
  "s3.bucket",
  "rds.instance",
] as const;

export type ResourceType = (typeof RESOURCE_TYPES)[number];

export type DiscoveredResource = {
  /** Provider-native identifier (instance id, volume id, bucket name, ...) */
  id: string;
  provider: string;
  service: string;
  type: ResourceType;
  region: string;
  name: string;
  arn?: string;
  state?: string;
  attributes: Record<string, unknown>;
  discoveredAt: string;
};

export type DiscoveryStatus =
  | "ok"
  | "access_denied"
  | "unsupported"
  | "failed"
  | "skipped";

export type ServiceScanResult = {
  service: string;
  region: string;
  status: DiscoveryStatus;
  resourceCount: number;
  message: string;
  /** Permission or API errors observed while scanning, sanitized. */
  errors?: string[];
};

export type ResourceRelation = {
  sourceId: string;
  targetId: string;
  type: string;
  /** true when the edge is not proven by an explicit API field. */
  inferred: boolean;
  label: string;
};

export type AccountIdentity = {
  accountId: string;
  arn: string;
  userId?: string;
  partition: string;
};

export type ConnectionTestResult = {
  ok: boolean;
  identity?: AccountIdentity;
  checkedAt: string;
  checks: { name: string; status: "pass" | "fail" | "warn"; detail: string }[];
};

export type CostEstimateLine = {
  resourceId: string;
  service: string;
  component: string;
  monthlyUsd: number;
  basis: string;
  pricingSource: string;
};

export type CostEstimate = {
  accountId: string;
  region: string;
  currency: "USD";
  monthlyUsd: number;
  generatedAt: string;
  lines: CostEstimateLine[];
  assumptions: string[];
  missingComponents: string[];
};
