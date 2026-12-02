import { describe, expect, it } from "vitest";

import { computeRisks } from "@/lib/intelligence/risks";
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
    service: type.split(".")[0],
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

describe("computeRisks", () => {
  it("raises a critical risk for an internet-open security group", () => {
    const report = computeRisks({
      resources: [
        resource("sg-1", "ec2.security-group", {
          ingressRules: [{ sources: ["0.0.0.0/0"] }],
        }),
      ],
      scans: [okScan],
      requestedServices: ["ec2"],
    });

    const risk = report.risks.find((r) => r.id === "risk-open-sg");
    expect(risk).toBeDefined();
    expect(risk?.severity).toBe("critical");
    expect(risk?.evidence[0]).toContain("0.0.0.0/0");
    expect(report.counts.critical).toBe(1);
  });

  it("raises an availability risk for a single-AZ database", () => {
    const report = computeRisks({
      resources: [
        resource("db-1", "rds.instance", { engine: "postgres", multiAz: false }),
      ],
      scans: [okScan],
      requestedServices: ["rds"],
    });

    const risk = report.risks.find((r) => r.id === "risk-single-az-db");
    expect(risk?.severity).toBe("high");
    expect(risk?.affectedResourceIds).toContain("db-1");
  });

  it("raises a coverage risk when a scan was denied", () => {
    const report = computeRisks({
      resources: [],
      scans: [
        {
          service: "s3",
          region: "us-east-1",
          status: "access_denied",
          resourceCount: 0,
          message: "User is not authorized to perform s3:ListAllMyBuckets",
        },
      ],
      requestedServices: ["s3"],
    });

    const risk = report.risks.find((r) => r.id === "risk-permission-gap");
    expect(risk?.severity).toBe("high");
    expect(risk?.evidence[0]).toContain("not authorized");
  });

  it("always reports the coverage gaps it cannot assess", () => {
    const report = computeRisks({
      resources: [],
      scans: [okScan],
      requestedServices: ["ec2", "rds"],
    });

    const areas = report.coverageGaps.map((gap) => gap.area);
    expect(areas).toContain("Utilisation and saturation");
    expect(areas).toContain("Application topology");
    expect(areas).toContain("Service coverage");
  });

  it("produces no risk findings for a clean inventory", () => {
    const report = computeRisks({
      resources: [
        resource("i-1", "ec2.instance", {
          instanceType: "t3.micro",
          securityGroupIds: ["sg-1"],
        }),
      ],
      scans: [okScan],
      requestedServices: ["ec2"],
    });

    expect(report.risks).toHaveLength(0);
  });
});
