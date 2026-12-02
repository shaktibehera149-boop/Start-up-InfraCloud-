import { describe, expect, it } from "vitest";
import {
  DescribeInstancesCommand,
  DescribeSecurityGroupsCommand,
  DescribeVolumesCommand,
  type EC2Client,
} from "@aws-sdk/client-ec2";
import { ListBucketsCommand, type S3Client } from "@aws-sdk/client-s3";
import { DescribeDBInstancesCommand, type RDSClient } from "@aws-sdk/client-rds";
import { GetCallerIdentityCommand, type STSClient } from "@aws-sdk/client-sts";

import { AwsProvider } from "@/lib/aws/aws-provider";
import { buildRelations } from "@/lib/aws/discovery";
import { computeReadiness } from "@/lib/intelligence/readiness";

function fakeClients() {
  const ec2 = {
    send: async (command: unknown) => {
      if (command instanceof DescribeInstancesCommand) {
        return {
          Reservations: [
            {
              Instances: [
                {
                  InstanceId: "i-0001",
                  InstanceType: "t3.small",
                  State: { Name: "running" },
                  VpcId: "vpc-1",
                  SubnetId: "subnet-1",
                  SecurityGroups: [{ GroupId: "sg-1" }],
                  PublicIpAddress: "203.0.113.5",
                  PlatformDetails: "linux",
                },
              ],
            },
          ],
        };
      }
      if (command instanceof DescribeSecurityGroupsCommand) {
        return {
          SecurityGroups: [
            {
              GroupId: "sg-1",
              GroupName: "app-sg",
              VpcId: "vpc-1",
              IpPermissions: [
                { IpProtocol: "tcp", FromPort: 443, ToPort: 443, IpRanges: [{ CidrIp: "10.0.0.0/8" }] },
              ],
              IpPermissionsEgress: [],
            },
          ],
        };
      }
      if (command instanceof DescribeVolumesCommand) {
        return {
          Volumes: [
            {
              VolumeId: "vol-0001",
              Size: 100,
              VolumeType: "gp3",
              Encrypted: false,
              State: "in-use",
              Attachments: [
                { InstanceId: "i-0001", Device: "/dev/sda1" },
              ],
            },
          ],
        };
      }
      return {};
    },
  } as unknown as EC2Client;

  const s3 = {
    send: async (command: unknown) => {
      if (command instanceof ListBucketsCommand) {
        return {
          Buckets: [{ Name: "acme-artifacts", CreationDate: new Date("2026-01-01") }],
        };
      }
      return { LocationConstraint: "us-east-1" };
    },
  } as unknown as S3Client;

  const rds = {
    send: async (command: unknown) => {
      if (command instanceof DescribeDBInstancesCommand) {
        return {
          DBInstances: [
            {
              DBInstanceIdentifier: "orders-db",
              Engine: "postgres",
              EngineVersion: "15.4",
              DBInstanceClass: "db.t3.medium",
              AllocatedStorage: 200,
              StorageType: "gp3",
              MultiAZ: false,
              DBInstanceStatus: "available",
              DBSubnetGroup: { VpcId: "vpc-1", DBSubnetGroupName: "app-subnets" },
              VpcSecurityGroups: [{ VpcSecurityGroupId: "sg-1" }],
            },
          ],
        };
      }
      return {};
    },
  } as unknown as RDSClient;

  const sts = {
    send: async (command: unknown) => {
      if (command instanceof GetCallerIdentityCommand) {
        return {
          Account: "123456789012",
          Arn: "arn:aws:iam::123456789012:user/infra",
          UserId: "AIDAEXAMPLE",
        };
      }
      return {};
    },
  } as unknown as STSClient;

  return {
    ec2: () => ec2,
    s3: () => s3,
    rds: () => rds,
    sts: () => sts,
  };
}

describe("AwsProvider discovery", () => {
  it("normalises resources and relations from the AWS responses", async () => {
    const provider = new AwsProvider({ mode: "env" }, fakeClients());
    const { resources, scans } = await provider.discover({
      regions: ["us-east-1"],
      services: ["ec2", "s3", "rds"],
    });

    expect(resources.map((r) => r.type).sort()).toEqual([
      "ec2.instance",
      "ec2.security-group",
      "ec2.volume",
      "rds.instance",
      "s3.bucket",
    ]);

    expect(scans.every((scan) => scan.status === "ok")).toBe(true);

    const instance = resources.find((r) => r.type === "ec2.instance");
    expect(instance?.attributes.publicIp).toBe("203.0.113.5");
    expect(instance?.attributes.instanceType).toBe("t3.small");

    const volume = resources.find((r) => r.type === "ec2.volume");
    expect(volume?.attributes.sizeGiB).toBe(100);
    expect(volume?.attributes.attachedInstanceId).toBe("i-0001");

    const database = resources.find((r) => r.type === "rds.instance");
    expect(database?.attributes.engine).toBe("postgres");
    expect(database?.attributes.multiAz).toBe(false);

    const relations = buildRelations(resources);
    expect(relations.some((r) => r.type === "volume_attached_to")).toBe(true);
    expect(relations.some((r) => r.type === "database_in_security_group")).toBe(true);
  });

  it("produces an explainable readiness assessment from the same data", async () => {
    const provider = new AwsProvider({ mode: "env" }, fakeClients());
    const { resources, scans } = await provider.discover({
      regions: ["us-east-1"],
      services: ["ec2", "s3", "rds"],
    });

    const readiness = computeReadiness({
      resources,
      scans,
      requestedServices: ["ec2", "s3", "rds"],
      regions: ["us-east-1"],
    });

    const names = readiness.factors.map((factor) => factor.name);
    expect(names).toContain("Public IP exposure");
    expect(names).toContain("Unencrypted block storage");
    expect(names).toContain("Single-AZ databases");
    expect(names).toContain("Self-managed database engines");
    expect(readiness.score).toBeLessThan(100);
    expect(readiness.score).toBeGreaterThan(0);
  });

  it("marks an unsupported service instead of pretending it was scanned", async () => {
    const provider = new AwsProvider({ mode: "env" }, fakeClients());
    const { resources, scans } = await provider.discover({
      regions: ["us-east-1"],
      services: ["lambda"],
    });

    expect(resources).toHaveLength(0);
    expect(scans[0].status).toBe("unsupported");
  });
});
