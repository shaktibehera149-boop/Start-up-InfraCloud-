import { describe, expect, it } from "vitest";

import { computeReadiness } from "@/lib/intelligence/readiness";
import type { DiscoveredResource, ServiceScanResult } from "@/lib/aws/types";

const discoveredAt = "2026-01-01T00:00:00.000Z";

function resource(
  id: string,
  type: DiscoveredResource["type"],
  attributes: Record<string, unknown>,
): DiscoveredResource {
  return {
    id,
    provider: "aws",
    service: type.startsWith("ec2") ? "ec2" : type.startsWith("rds") ? "rds" : "s3",
    type,
    region: "us-east-1",
    name: id,
    attributes,
    discoveredAt,
  };
}

const okScan: ServiceScanResult = {
  service: "ec2",
  region: "us-east-1",
  status: "ok",
  resourceCount: 1,
  message: "ok",
};

describe("computeReadiness", () => {
  it("returns a full score with no deduction factors for a clean inventory", () => {
    const result = computeReadiness({
      resources: [
        resource("i-1", "ec2.instance", {
          instanceType: "t3.micro",
          securityGroupIds: ["sg-1"],
        }),
      ],
      scans: [okScan],
      requestedServices: ["ec2"],
      regions: ["us-east-1"],
    });

    expect(result.score).toBe(100);
    expect(result.factors).toHaveLength(0);
    expect(result.band).toBe("high");
  });

  it("deducts points and names the evidence for public exposure", () => {
    const result = computeReadiness({
      resources: [
        resource("i-1", "ec2.instance", {
          instanceType: "t3.small",
          publicIp: "203.0.113.10",
        }),
      ],
      scans: [okScan],
      requestedServices: ["ec2"],
      regions: ["us-east-1"],
    });

    const factor = result.factors.find(
      (entry) => entry.name === "Public IP exposure",
    );
    expect(factor).toBeDefined();
    expect(factor?.evidence).toContain("i-1 (203.0.113.10)");
    expect(result.score).toBeLessThan(100);
  });

  it("reports missing information as gaps rather than as scores", () => {
    const result = computeReadiness({
      resources: [],
      scans: [okScan],
      requestedServices: ["ec2", "rds"],
      regions: ["us-east-1"],
    });

    const areas = result.gaps.map((gap) => gap.area);
    expect(areas).toContain("Utilisation telemetry");
    expect(areas).toContain("Application dependencies");
    expect(areas).toContain("Service coverage");
  });
});
