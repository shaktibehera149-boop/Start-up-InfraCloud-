import type {
  AccountIdentity,
  ConnectionTestResult,
  DiscoveredResource,
  ServiceScanResult,
} from "./types";

/**
 * Provider abstraction. Every cloud-specific behaviour lives behind this
 * interface so that Azure and Google Cloud can be added later without
 * rewriting the application layer.
 */
export interface CloudProvider {
  readonly id: string;
  readonly displayName: string;

  /** Resolve the identity behind the configured credentials. */
  getIdentity(): Promise<AccountIdentity>;

  /** Verify that the configured credentials can read the required services. */
  testConnection(): Promise<ConnectionTestResult>;

  /** Read-only inventory across the requested regions and services. */
  discover(input: {
    regions: string[];
    services: string[];
  }): Promise<{ resources: DiscoveredResource[]; scans: ServiceScanResult[] }>;
}
