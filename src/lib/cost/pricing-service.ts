import {
  GetProductsCommand,
  PricingClient,
  type PricingClientConfig,
  type Filter,
} from "@aws-sdk/client-pricing";

/**
 * Thin wrapper around the AWS Price List Query API.
 *
 * The pricing endpoint only answers in us-east-1, so a single regional client
 * is used for every lookup and the requested region is expressed as a filter.
 * Every price returned carries the region and the SKU it came from, so an
 * estimate can always be traced back to a source price.
 */

export type PriceQuote = {
  sku: string;
  productFamily: string;
  usageType: string;
  region: string;
  unit: string;
  pricePerUnit: number;
  currency: string;
  description: string;
  retrievedAt: string;
};

export type PriceLookup =
  | { kind: "ec2"; region: string; instanceType: string; operatingSystem?: string }
  | { kind: "ebs"; region: string; volumeType: string }
  | { kind: "rds"; region: string; instanceClass: string; engine: string; multiAz: boolean };

const PRICING_REGION = "us-east-1";

const REGION_LOCATION: Record<string, string> = {
  "us-east-1": "US East (N. Virginia)",
  "us-east-2": "US East (Ohio)",
  "us-west-1": "US West (N. California)",
  "us-west-2": "US West (Oregon)",
  "ap-south-1": "Asia Pacific (Mumbai)",
  "ap-southeast-1": "Asia Pacific (Singapore)",
  "ap-southeast-2": "Asia Pacific (Sydney)",
  "ap-northeast-1": "Asia Pacific (Tokyo)",
  "ap-northeast-2": "Asia Pacific (Seoul)",
  "eu-central-1": "Europe (Frankfurt)",
  "eu-west-1": "Europe (Ireland)",
  "eu-west-2": "Europe (London)",
  "eu-west-3": "Europe (Paris)",
  "eu-north-1": "Europe (Stockholm)",
  "sa-east-1": "South America (Sao Paulo)",
};

export function locationForRegion(region: string): string | undefined {
  return REGION_LOCATION[region];
}

export class PricingService {
  private client: PricingClient | null = null;

  constructor(private readonly config: PricingClientConfig = {}) {}

  private getClient(): PricingClient {
    if (!this.client) {
      this.client = new PricingClient({
        region: PRICING_REGION,
        ...this.config,
      });
    }
    return this.client;
  }

  async getQuote(lookup: PriceLookup): Promise<PriceQuote | null> {
    const location = locationForRegion(lookup.region);
    if (!location) return null;

    const filters: Filter[] = [
      { Type: "TERM_MATCH", Field: "regionCode", Value: lookup.region },
    ];
    let serviceCode = "AmazonEC2";

    if (lookup.kind === "ec2") {
      filters.push(
        { Type: "TERM_MATCH", Field: "instanceType", Value: lookup.instanceType },
        {
          Type: "TERM_MATCH",
          Field: "operatingSystem",
          Value: lookup.operatingSystem ?? "Linux",
        },
        { Type: "TERM_MATCH", Field: "tenancy", Value: "Shared" },
        { Type: "TERM_MATCH", Field: "capacitystatus", Value: "Used" },
        { Type: "TERM_MATCH", Field: "preInstalledSw", Value: "NA" },
      );
    } else if (lookup.kind === "ebs") {
      filters.push({
        Type: "TERM_MATCH",
        Field: "volumeApiName",
        Value: lookup.volumeType,
      });
    } else {
      serviceCode = "AmazonRDS";
      filters.push(
        { Type: "TERM_MATCH", Field: "instanceType", Value: lookup.instanceClass },
        { Type: "TERM_MATCH", Field: "databaseEngine", Value: lookup.engine },
        {
          Type: "TERM_MATCH",
          Field: "deploymentOption",
          Value: lookup.multiAz ? "Multi-AZ" : "Single-AZ",
        },
      );
    }

    const response = await this.getClient().send(
      new GetProductsCommand({
        ServiceCode: serviceCode,
        Filters: filters,
        MaxResults: 100,
      }),
    );

    const priceMap: unknown[] = response.PriceList ?? [];
    if (priceMap.length === 0) return null;

    // Prefer the "On Demand" term when several purchase options exist.
    const parsed: PriceQuote[] = priceMap
      .map((entry: unknown) => parsePriceEntry(entry, lookup.region))
      .filter((entry: PriceQuote | null): entry is PriceQuote => entry !== null);

    if (parsed.length === 0) return null;

    const onDemand = parsed.filter((entry) => /on.?demand/i.test(entry.description));
    const candidates = onDemand.length > 0 ? onDemand : parsed;
    const chosen = [...candidates].sort((a, b) => a.pricePerUnit - b.pricePerUnit)[0];

    return chosen;
  }
}

function parsePriceEntry(entry: unknown, region: string): PriceQuote | null {
  const wrapper = entry as {
    product?: {
      productFamily?: string;
      sku?: string;
      attributes?: Record<string, string>;
    };
    serviceCode?: string;
    terms?: Record<
      string,
      {
        priceDimensions?: Record<
          string,
          {
            unit?: string;
            pricePerUnit?: Record<string, string>;
            description?: string;
          }
        >;
      }
    >;
  };

  const product = wrapper.product;
  if (!product?.sku) return null;

  for (const term of Object.values(wrapper.terms ?? {})) {
    for (const dimension of Object.values(term.priceDimensions ?? {})) {
      const raw = dimension.pricePerUnit?.USD;
      if (!raw) continue;
      const price = Number(raw);
      if (!Number.isFinite(price)) continue;
      return {
        sku: product.sku,
        productFamily: product.productFamily ?? "unknown",
        usageType: product.attributes?.usagetype ?? "unknown",
        region,
        unit: dimension.unit ?? "Hrs",
        pricePerUnit: price,
        currency: "USD",
        description:
          dimension.description ??
          `${product.productFamily ?? "On Demand"} ${product.attributes?.usagetype ?? ""}`,
        retrievedAt: new Date().toISOString(),
      };
    }
  }

  return null;
}
