import { describe, expect, it } from "vitest";

import { buildRelations } from "@/lib/aws/discovery";
import type { DiscoveredResource } from "@/lib/aws/types";

function resource(
  partial: Partial<DiscoveredResource> & Pick<DiscoveredResource, "id" | "type">,
): DiscoveredResource {
  return {
    provider: "aws",
    service: "ec2",
    region: "us-east-1",
    name: partial.id,
    attributes: {},
    discoveredAt: "2026-01-01T00:00:00.000Z",
    ...partial,
  };
}

describe("buildRelations", () => {
  it("links an instance to its subnet, vpc and security groups", () => {
    const resources = [
      resource({
        id: "vpc-1",
        type: "ec2.vpc",
      }),
      resource({
        id: "subnet-1",
        type: "ec2.subnet",
        attributes: { vpcId: "vpc-1" },
      }),
      resource({
        id: "sg-1",
        type: "ec2.security-group",
        attributes: { vpcId: "vpc-1" },
      }),
      resource({
        id: "i-1",
        type: "ec2.instance",
        attributes: {
          vpcId: "vpc-1",
          subnetId: "subnet-1",
          securityGroupIds: ["sg-1"],
        },
      }),
    ];

    const relations = buildRelations(resources);
    const types = relations.map((relation) => relation.type);

    expect(types).toContain("instance_in_subnet");
    expect(types).toContain("instance_in_vpc");
    expect(types).toContain("instance_in_security_group");
    expect(types).toContain("subnet_in_vpc");
    expect(relations.every((relation) => relation.inferred === false)).toBe(true);
  });

  it("links a volume to the instance it is attached to", () => {
    const resources = [
      resource({ id: "i-1", type: "ec2.instance" }),
      resource({
        id: "vol-1",
        type: "ec2.volume",
        attributes: { attachedInstanceId: "i-1" },
      }),
    ];

    const relations = buildRelations(resources);
    expect(relations).toHaveLength(1);
    expect(relations[0].type).toBe("volume_attached_to");
    expect(relations[0].sourceId).toBe("vol-1");
    expect(relations[0].targetId).toBe("i-1");
  });

  it("does not create edges to resources that were not discovered", () => {
    const resources = [
      resource({
        id: "i-1",
        type: "ec2.instance",
        attributes: { subnetId: "subnet-missing" },
      }),
    ];

    expect(buildRelations(resources)).toHaveLength(0);
  });
});
