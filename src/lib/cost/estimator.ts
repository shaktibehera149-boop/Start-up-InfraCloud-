import type { DiscoveredResource } from "@/lib/aws/types";
import { PricingService, type PriceQuote } from "./pricing-service";

export type CostLine = {
  resourceId: string;
  resourceType: string;
  service: string;
  component: string;
  region: string;
  monthlyUsd: number;
  quantity: string;
  unitPriceUsd: number;
  unit: string;
  pricingSource: string;
  sku?: string;
  pricingRetrievedAt?: string;
};

export type CostEstimate = {
  monthlyUsd: number;
  currency: "USD";
  generatedAt: string;
  lines: CostLine[];
  assumptions: string[];
  missingComponents: string[];
  optimizations: OptimizationOpportunity[];
  byRegion: { region: string; monthlyUsd: number }[];
  byService: { service: string; monthlyUsd: number }[];
};

export type OptimizationOpportunity = {
  id: string;
  title: string;
  resourceId: string;
  estimatedMonthlySavingUsd: number;
  confidence: "high" | "medium";
  rationale: string;
  evidence: string[];
};

const HOURS_PER_MONTH = 730;
const GB_MONTH = 1024;

export type PricingResolver = (lookup: {
  kind: "ec2" | "ebs" | "rds";
  region: string;
  instanceType?: string;
  volumeType?: string;
  instanceClass?: string;
  engine?: string;
  multiAz?: boolean;
}) => Promise<PriceQuote | null>;

export function createPricingResolver(service: PricingService): PricingResolver {
  return async (lookup) => {
    if (lookup.kind === "ec2" && lookup.instanceType) {
      return service.getQuote({
        kind: "ec2",
        region: lookup.region,
        instanceType: lookup.instanceType,
      });
    }
    if (lookup.kind === "ebs" && lookup.volumeType) {
      return service.getQuote({
        kind: "ebs",
        region: lookup.region,
        volumeType: lookup.volumeType,
      });
    }
    if (lookup.kind === "rds" && lookup.instanceClass && lookup.engine) {
      return service.getQuote({
        kind: "rds",
        region: lookup.region,
        instanceClass: lookup.instanceClass,
        engine: lookup.engine,
        multiAz: lookup.multiAz ?? false,
      });
    }
    return null;
  };
}

/**
 * Builds a monthly cost estimate for discovered resources using the AWS Price
 * List API. Anything that cannot be priced is reported as a missing component
 * instead of being estimated from memory.
 */
export async function estimateCosts(
  resources: DiscoveredResource[],
  resolvePricing: PricingResolver,
): Promise<CostEstimate> {
  const lines: CostLine[] = [];
  const missingComponents: string[] = [];
  const optimizations: OptimizationOpportunity[] = [];

  for (const resource of resources) {
    const attrs = resource.attributes as Record<string, unknown>;

    if (resource.type === "ec2.instance") {
      const instanceType = String(attrs.instanceType ?? "");
      const quote = instanceType
        ? await resolvePricing({
            kind: "ec2",
            region: resource.region,
            instanceType,
          })
        : null;

      if (!quote) {
        missingComponents.push(
          `No public price found for EC2 instance type ${instanceType || "unknown"} in ${resource.region}.`,
        );
        continue;
      }

      const hourly = quote.pricePerUnit;
      const monthly = hourly * HOURS_PER_MONTH;
      lines.push({
        resourceId: resource.id,
        resourceType: resource.type,
        service: "EC2",
        component: "On-demand compute",
        region: resource.region,
        monthlyUsd: monthly,
        quantity: `${HOURS_PER_MONTH} h`,
        unitPriceUsd: hourly,
        unit: quote.unit,
        pricingSource: `AWS Price List (${quote.productFamily})`,
        sku: quote.sku,
        pricingRetrievedAt: quote.retrievedAt,
      });

      if (attrs.publicIp) {
        optimizations.push({
          id: `opt-public-ip-${resource.id}`,
          title: "Review public IP exposure",
          resourceId: resource.id,
          estimatedMonthlySavingUsd: 0,
          confidence: "medium",
          rationale:
            "This instance has a public address. Public IP charges are minor, but the exposure must be reviewed during migration.",
          evidence: [`Instance ${resource.id} has a public IP address`],
        });
      }
    }

    if (resource.type === "ec2.volume") {
      const volumeType = String(attrs.volumeType ?? "gp3");
      const sizeGiB = Number(attrs.sizeGiB ?? 0);
      const quote = await resolvePricing({
        kind: "ebs",
        region: resource.region,
        volumeType,
      });

      if (!quote) {
        missingComponents.push(
          `No public price found for EBS volume type ${volumeType} in ${resource.region}.`,
        );
        continue;
      }

      // The price list returns price per GB-month for storage volumes.
      const monthly = quote.pricePerUnit * sizeGiB;
      lines.push({
        resourceId: resource.id,
        resourceType: resource.type,
        service: "EBS",
        component: `${volumeType} storage`,
        region: resource.region,
        monthlyUsd: monthly,
        quantity: `${sizeGiB} GiB`,
        unitPriceUsd: quote.pricePerUnit,
        unit: quote.unit,
        pricingSource: `AWS Price List (${quote.productFamily})`,
        sku: quote.sku,
        pricingRetrievedAt: quote.retrievedAt,
      });

      if (attrs.encrypted === false) {
        optimizations.push({
          id: `opt-encrypt-${resource.id}`,
          title: "Enable EBS encryption",
          resourceId: resource.id,
          estimatedMonthlySavingUsd: 0,
          confidence: "medium",
          rationale:
            "The volume is unencrypted. Enabling default encryption protects data at rest and simplifies the target-state design.",
          evidence: [`Volume ${resource.id} reports encrypted=false`],
        });
      }
    }

    if (resource.type === "rds.instance") {
      const instanceClass = String(attrs.instanceClass ?? "");
      const engine = String(attrs.engine ?? "");
      const quote = instanceClass && engine
        ? await resolvePricing({
            kind: "rds",
            region: resource.region,
            instanceClass,
            engine,
            multiAz: attrs.multiAz === true,
          })
        : null;

      if (!quote) {
        missingComponents.push(
          `No public price found for RDS class ${instanceClass} (${engine}) in ${resource.region}.`,
        );
        continue;
      }

      const hourly = quote.pricePerUnit;
      const monthly = hourly * HOURS_PER_MONTH;
      lines.push({
        resourceId: resource.id,
        resourceType: resource.type,
        service: "RDS",
        component: attrs.multiAz === true ? "Multi-AZ instance" : "Single-AZ instance",
        region: resource.region,
        monthlyUsd: monthly,
        quantity: `${HOURS_PER_MONTH} h`,
        unitPriceUsd: hourly,
        unit: quote.unit,
        pricingSource: `AWS Price List (${quote.productFamily})`,
        sku: quote.sku,
        pricingRetrievedAt: quote.retrievedAt,
      });
    }
  }

  const monthlyUsd = lines.reduce((acc, line) => acc + line.monthlyUsd, 0);

  const byRegionMap = new Map<string, number>();
  const byServiceMap = new Map<string, number>();
  for (const line of lines) {
    byRegionMap.set(line.region, (byRegionMap.get(line.region) ?? 0) + line.monthlyUsd);
    byServiceMap.set(line.service, (byServiceMap.get(line.service) ?? 0) + line.monthlyUsd);
  }

  return {
    monthlyUsd,
    currency: "USD",
    generatedAt: new Date().toISOString(),
    lines,
    assumptions: [
      `Compute and database pricing assumes ${HOURS_PER_MONTH} hours of continuous usage per month (on-demand rates, no commitment discounts).`,
      "EBS and RDS storage volumes are charged per GB-month at the on-demand rate for the volume type in the resource's own region.",
      "Data transfer, support plans, savings plans, reserved instances, NAT and cross-AZ traffic are excluded because they depend on usage data InfraCloud cannot observe.",
      "S3, CloudWatch, Route 53, KMS and other ancillary services are not yet priced.",
      "Public prices were retrieved from the AWS Price List API at the timestamps shown on each line; they are estimates of list price, not your actual bill.",
    ],
    missingComponents,
    optimizations,
    byRegion: [...byRegionMap.entries()]
      .map(([region, value]) => ({ region, monthlyUsd: value }))
      .sort((a, b) => b.monthlyUsd - a.monthlyUsd),
    byService: [...byServiceMap.entries()]
      .map(([service, value]) => ({ service, monthlyUsd: value }))
      .sort((a, b) => b.monthlyUsd - a.monthlyUsd),
  };
}

export const GIGABYTES_PER_GIBIBYTE = GB_MONTH;
