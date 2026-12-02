import { describe, expect, it } from "vitest";

import { estimateCosts, type PricingResolver } from "@/lib/cost/estimator";
import type { DiscoveredResource } from "@/lib/aws/types";

const discoveredAt = "2026-01-01T00:00:00.000Z";

function resource(
  id: string,
  type: DiscoveredResource["type"],
  attributes: Record<string, unknown>,
): DiscoveredResource {
  return {
    id,
    provider: "aws",
    service: type.split(".")[0],
    type,
    region: "us-east-1",
    name: id,
    attributes,
    discoveredAt,
  };
}

const fakePricing: PricingResolver = async (lookup) => {
  if (lookup.kind === "ec2") {
    return {
      sku: "sku-ec2",
      productFamily: "Compute Instance",
      usageType: "USW2-BoxUsage",
      region: lookup.region ?? "us-east-1",
      unit: "Hrs",
      pricePerUnit: 0.0416,
      currency: "USD",
      description: "On Demand Linux",
      retrievedAt: "2026-01-01T00:00:00.000Z",
    };
  }
  if (lookup.kind === "ebs") {
    return {
      sku: "sku-ebs",
      productFamily: "Storage",
      usageType: "EBS:VolumeUsage.gp3",
      region: lookup.region ?? "us-east-1",
      unit: "GB-Mo",
      pricePerUnit: 0.08,
      currency: "USD",
      description: "EBS gp3 storage",
      retrievedAt: "2026-01-01T00:00:00.000Z",
    };
  }
  return {
    sku: "sku-rds",
    productFamily: "Database Instance",
    usageType: "InstanceUsage",
    region: lookup.region ?? "us-east-1",
    unit: "Hrs",
    pricePerUnit: 0.17,
    currency: "USD",
    description: "On Demand",
    retrievedAt: "2026-01-01T00:00:00.000Z",
  };
};

describe("estimateCosts", () => {
  it("prices EC2, EBS and RDS lines from the resolver", async () => {
    const estimate = await estimateCosts(
      [
        resource("i-1", "ec2.instance", { instanceType: "t3.small" }),
        resource("vol-1", "ec2.volume", { sizeGiB: 100, volumeType: "gp3" }),
        resource("db-1", "rds.instance", {
          instanceClass: "db.t3.medium",
          engine: "postgres",
          multiAz: false,
        }),
      ],
      fakePricing,
    );

    expect(estimate.lines).toHaveLength(3);
    expect(estimate.monthlyUsd).toBeCloseTo(
      0.0416 * 730 + 0.08 * 100 + 0.17 * 730,
      5,
    );
    expect(estimate.currency).toBe("USD");
    expect(estimate.byService.map((s) => s.service).sort()).toEqual([
      "EBS",
      "EC2",
      "RDS",
    ]);
  });

  it("reports unpriceable resources as missing components instead of guessing", async () => {
    const estimate = await estimateCosts(
      [resource("i-1", "ec2.instance", { instanceType: "unknown.type" })],
      async () => null,
    );

    expect(estimate.lines).toHaveLength(0);
    expect(estimate.monthlyUsd).toBe(0);
    expect(estimate.missingComponents[0]).toContain("unknown.type");
  });

  it("states the on-demand 730 hour assumption and the excluded components", async () => {
    const estimate = await estimateCosts([], fakePricing);
    expect(estimate.assumptions[0]).toContain("730");
    expect(
      estimate.assumptions.some((a) => a.includes("Data transfer")),
    ).toBe(true);
  });
});
