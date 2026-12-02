import { describe, expect, it } from "vitest";

import { generateTerraform } from "@/lib/terraform/generator";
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

describe("generateTerraform", () => {
  it("emits one file per concern plus variables, outputs and a readme", () => {
    const bundle = generateTerraform([
      resource("i-1", "ec2.instance", {
        instanceType: "t3.small",
        subnetId: "subnet-1",
        securityGroupIds: ["sg-1"],
      }),
      resource("vol-1", "ec2.volume", { sizeGiB: 50, volumeType: "gp3" }),
      resource("db-1", "rds.instance", {
        instanceClass: "db.t3.micro",
        engine: "postgres",
        engineVersion: "15.4",
        allocatedStorageGiB: 20,
        multiAz: true,
        securityGroupIds: ["sg-1"],
      }),
      resource("bucket-1", "s3.bucket", {}),
    ]);

    const names = bundle.files.map((file) => file.name);
    expect(names).toContain("versions.tf");
    expect(names).toContain("variables.tf");
    expect(names).toContain("compute.tf");
    expect(names).toContain("storage.tf");
    expect(names).toContain("database.tf");
    expect(names).toContain("outputs.tf");
    expect(names).toContain("README.md");

    const compute = bundle.files.find((file) => file.name === "compute.tf");
    expect(compute?.content).toContain('resource "aws_instance" "instance_i_1"');
    expect(compute?.content).toContain("var.instance_type_i-1");
  });

  it("flags an internet-open security group as an error", () => {
    const bundle = generateTerraform([
      resource("sg-1", "ec2.security-group", {
        ingressRules: [{ sources: ["0.0.0.0/0"] }],
      }),
    ]);

    const finding = bundle.findings.find((f) => f.severity === "error");
    expect(finding?.resourceId).toBe("sg-1");
    expect(finding?.message).toContain("unrestricted inbound traffic");
  });

  it("never states that infrastructure was applied", () => {
    const bundle = generateTerraform([
      resource("i-1", "ec2.instance", { instanceType: "t3.micro" }),
    ]);
    const readme = bundle.files.find((file) => file.name === "README.md");
    expect(readme?.content).toContain("never applies infrastructure");
  });
});
