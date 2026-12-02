import {
  EC2Client,
  DescribeInstancesCommand,
  DescribeVolumesCommand,
  DescribeVpcsCommand,
  DescribeSubnetsCommand,
  DescribeSecurityGroupsCommand,
  DescribeRouteTablesCommand,
} from "@aws-sdk/client-ec2";
import { S3Client, ListBucketsCommand, GetBucketLocationCommand } from "@aws-sdk/client-s3";
import { RDSClient, DescribeDBInstancesCommand } from "@aws-sdk/client-rds";
import {
  STSClient,
  GetCallerIdentityCommand,
  AssumeRoleCommand,
  type STSClientConfig,
} from "@aws-sdk/client-sts";
import { fromIni } from "@aws-sdk/credential-providers";
import type {
  AwsCredentialIdentity,
  AwsCredentialIdentityProvider,
} from "@aws-sdk/types";

import type { CloudProvider } from "./provider";
import type {
  AccountIdentity,
  ConnectionTestResult,
  DiscoveredResource,
  ServiceScanResult,
} from "./types";

export type CredentialMode = "profile" | "env" | "role" | "static";

export type AwsConnectionConfig = {
  mode: CredentialMode;
  /** AWS CLI profile name, used by `profile` and as the base for `role`. */
  profile?: string;
  /** Role ARN for cross-account `role` mode. */
  roleArn?: string;
  /** External id used for the assume-role call. */
  externalId?: string;
  /** Static credentials (decrypted at runtime, never logged). */
  accessKeyId?: string;
  secretAccessKey?: string;
  sessionToken?: string;
};

export const DISCOVERABLE_SERVICES = ["ec2", "s3", "rds"] as const;

type ScanAccumulator = {
  resources: DiscoveredResource[];
  scans: ServiceScanResult[];
};

export type AwsClientFactories = {
  ec2?: (region: string) => EC2Client;
  s3?: (region: string) => S3Client;
  rds?: (region: string) => RDSClient;
  sts?: () => STSClient;
};

export class AwsProvider implements CloudProvider {
  readonly id = "aws";
  readonly displayName = "Amazon Web Services";

  constructor(
    private readonly config: AwsConnectionConfig,
    private readonly clients: AwsClientFactories = {},
  ) {}

  private ec2Client(region: string) {
    return this.clients.ec2 ? this.clients.ec2(region) : undefined;
  }

  private async baseCredentials(): Promise<AwsCredentialIdentityProvider | AwsCredentialIdentity | undefined> {
    if (this.config.mode === "profile" && this.config.profile) {
      return fromIni({ profile: this.config.profile });
    }
    if (this.config.mode === "static" && this.config.accessKeyId && this.config.secretAccessKey) {
      return {
        accessKeyId: this.config.accessKeyId,
        secretAccessKey: this.config.secretAccessKey,
        ...(this.config.sessionToken ? { sessionToken: this.config.sessionToken } : {}),
      };
    }
    if (this.config.mode === "role") {
      const sts = new STSClient(
        this.config.profile
          ? {
              region: "us-east-1",
              credentials: fromIni({ profile: this.config.profile }),
            }
          : { region: "us-east-1" },
      );
      const assumed = await sts.send(
        new AssumeRoleCommand({
          RoleArn: this.config.roleArn,
          ExternalId: this.config.externalId,
          RoleSessionName: "infracloud-discovery",
        }),
      );
      const creds = assumed.Credentials;
      if (!creds) throw new Error("AssumeRole returned no credentials");
      return {
        accessKeyId: creds.AccessKeyId as string,
        secretAccessKey: creds.SecretAccessKey as string,
        ...(creds.SessionToken ? { sessionToken: creds.SessionToken } : {}),
      };
    }
    return undefined;
  }

  private async clientOptions(region: string) {
    const credentials = await this.baseCredentials();
    return { region, credentials } as const;
  }

  private async s3Options(region: string) {
    const credentials = await this.baseCredentials();
    return { region, credentials } as const;
  }

  private async resolveEc2(region: string) {
    const injected = this.clients.ec2?.(region);
    if (injected) return injected;
    return new EC2Client(await this.clientOptions(region));
  }

  private async resolveS3(region: string) {
    const injected = this.clients.s3?.(region);
    if (injected) return injected;
    return new S3Client(await this.s3Options(region));
  }

  private async resolveRds(region: string) {
    const injected = this.clients.rds?.(region);
    if (injected) return injected;
    return new RDSClient(await this.clientOptions(region));
  }

  private async resolveSts() {
    const injected = this.clients.sts?.();
    if (injected) return injected;
    return new STSClient(await this.stsConfig());
  }

  private async stsConfig(): Promise<STSClientConfig> {
    if (this.config.mode === "profile" && this.config.profile) {
      return {
        region: "us-east-1",
        credentials: fromIni({ profile: this.config.profile }),
      };
    }
    if (this.config.mode === "static" && this.config.accessKeyId && this.config.secretAccessKey) {
      return {
        region: "us-east-1",
        credentials: {
          accessKeyId: this.config.accessKeyId,
          secretAccessKey: this.config.secretAccessKey,
          ...(this.config.sessionToken ? { sessionToken: this.config.sessionToken } : {}),
        },
      };
    }
    return { region: "us-east-1" };
  }

  async getIdentity(): Promise<AccountIdentity> {
    const sts = await this.resolveSts();
    let identity;
    try {
      identity = await sts.send(new GetCallerIdentityCommand({}));
    } catch (error) {
      throw new Error(
        `Could not resolve AWS credentials for the configured mode (${this.config.mode}): ${sanitizeError(error)}`,
      );
    }
    return {
      accountId: identity.Account ?? "unknown",
      arn: identity.Arn ?? "unknown",
      userId: identity.UserId,
      partition: identity.Arn?.split(":")[1] ?? "aws",
    };
  }

  async testConnection(): Promise<ConnectionTestResult> {
    const checkedAt = new Date().toISOString();
    const checks: ConnectionTestResult["checks"] = [];
    let identity: AccountIdentity | undefined;

    try {
      identity = await this.getIdentity();
      checks.push({
        name: "sts:GetCallerIdentity",
        status: "pass",
        detail: `Authenticated as ${identity.arn}`,
      });
    } catch (error) {
      checks.push({
        name: "sts:GetCallerIdentity",
        status: "fail",
        detail: sanitizeError(error),
      });
      return { ok: false, checkedAt, checks };
    }

    const ec2 = await this.resolveEc2("us-east-1");
    try {
      await ec2.send(new DescribeVpcsCommand({ MaxResults: 5 }));
      checks.push({
        name: "ec2:DescribeVpcs",
        status: "pass",
        detail: "Read-only network inventory available",
      });
    } catch (error) {
      checks.push({
        name: "ec2:DescribeVpcs",
        status: classifyCheck(error),
        detail: sanitizeError(error),
      });
    }

    const s3 = await this.resolveS3("us-east-1");
    try {
      await s3.send(new ListBucketsCommand({}));
      checks.push({
        name: "s3:ListAllMyBuckets",
        status: "pass",
        detail: "Bucket inventory available",
      });
    } catch (error) {
      checks.push({
        name: "s3:ListAllMyBuckets",
        status: classifyCheck(error),
        detail: sanitizeError(error),
      });
    }

    const rds = await this.resolveRds("us-east-1");
    try {
      await rds.send(new DescribeDBInstancesCommand({ MaxRecords: 5 }));
      checks.push({
        name: "rds:DescribeDBInstances",
        status: "pass",
        detail: "Database inventory available",
      });
    } catch (error) {
      checks.push({
        name: "rds:DescribeDBInstances",
        status: classifyCheck(error),
        detail: sanitizeError(error),
      });
    }

    return { ok: true, identity, checkedAt, checks };
  }

  async discover(input: {
    regions: string[];
    services: string[];
  }): Promise<{ resources: DiscoveredResource[]; scans: ServiceScanResult[] }> {
    const accumulator: ScanAccumulator = { resources: [], scans: [] };
    const services = input.services.length
      ? input.services
      : [...DISCOVERABLE_SERVICES];

    for (const region of input.regions) {
      for (const service of services) {
        try {
          if (service === "ec2") {
            await this.scanEc2(region, accumulator);
          } else if (service === "s3") {
            await this.scanS3(region, accumulator);
          } else if (service === "rds") {
            await this.scanRds(region, accumulator);
          } else {
            accumulator.scans.push({
              service,
              region,
              status: "unsupported",
              resourceCount: 0,
              message: `Service '${service}' is not supported by the AWS provider yet.`,
            });
          }
        } catch (error) {
          accumulator.scans.push({
            service,
            region,
            status: classifyScan(error),
            resourceCount: 0,
            message: sanitizeError(error),
            errors: [sanitizeError(error)],
          });
        }
      }
    }

    return accumulator;
  }

  private async scanEc2(region: string, acc: ScanAccumulator) {
    const ec2 = await this.resolveEc2(region);
    const discoveredAt = new Date().toISOString();
    const errors: string[] = [];
    let count = 0;

    const instances = await paginate(async (token) => {
      const res = await ec2.send(
        new DescribeInstancesCommand({ NextToken: token, MaxResults: 100 }),
      );
      return { items: res.Reservations ?? [], next: res.NextToken };
    });
    for (const reservation of instances) {
      for (const instance of reservation.Instances ?? []) {
        count += 1;
        acc.resources.push({
          id: instance.InstanceId ?? "unknown",
          provider: "aws",
          service: "ec2",
          type: "ec2.instance",
          region,
          name: instance.InstanceId ?? "unknown",
          state: instance.State?.Name,
          attributes: {
            instanceType: instance.InstanceType,
            platform: instance.PlatformDetails,
            architecture: instance.Architecture,
            imageId: instance.ImageId,
            launchTime: instance.LaunchTime?.toISOString(),
            vpcId: instance.VpcId,
            subnetId: instance.SubnetId,
            availabilityZone: instance.Placement?.AvailabilityZone,
            securityGroupIds: (instance.SecurityGroups ?? []).map((g) => g.GroupId),
            privateIp: instance.PrivateIpAddress,
            publicIp: instance.PublicIpAddress,
            keyName: instance.KeyName,
            virtualizationType: instance.VirtualizationType,
          },
          discoveredAt,
        });
      }
    }

    const volumes = await paginate(async (token) => {
      const res = await ec2.send(
        new DescribeVolumesCommand({ NextToken: token, MaxResults: 100 }),
      );
      return { items: res.Volumes ?? [], next: res.NextToken };
    });
    for (const volume of volumes) {
      count += 1;
      acc.resources.push({
        id: volume.VolumeId ?? "unknown",
        provider: "aws",
        service: "ec2",
        type: "ec2.volume",
        region,
        name: volume.VolumeId ?? "unknown",
        arn: volume.VolumeArn,
        state: volume.State,
        attributes: {
          sizeGiB: volume.Size,
          volumeType: volume.VolumeType,
          iops: volume.Iops,
          throughput: volume.Throughput,
          encrypted: volume.Encrypted,
          kmsKeyId: volume.KmsKeyId,
          deviceName: volume.Attachments?.[0]?.Device,
          attachedInstanceId: volume.Attachments?.[0]?.InstanceId,
          availabilityZone: volume.AvailabilityZone,
        },
        discoveredAt,
      });
    }

    const vpcs = await paginate(async (token) => {
      const res = await ec2.send(
        new DescribeVpcsCommand({ NextToken: token, MaxResults: 100 }),
      );
      return { items: res.Vpcs ?? [], next: res.NextToken };
    });
    for (const vpc of vpcs) {
      count += 1;
      acc.resources.push({
        id: vpc.VpcId ?? "unknown",
        provider: "aws",
        service: "ec2",
        type: "ec2.vpc",
        region,
        name: (vpc.Tags ?? []).find((t) => t.Key === "Name")?.Value ?? vpc.VpcId ?? "vpc",
        state: vpc.State,
        attributes: {
          cidrBlock: vpc.CidrBlock,
          isDefault: vpc.IsDefault,
          dhcpOptionsId: vpc.DhcpOptionsId,
          instanceTenancy: vpc.InstanceTenancy,
        },
        discoveredAt,
      });
    }

    const subnets = await paginate(async (token) => {
      const res = await ec2.send(
        new DescribeSubnetsCommand({ NextToken: token, MaxResults: 100 }),
      );
      return { items: res.Subnets ?? [], next: res.NextToken };
    });
    for (const subnet of subnets) {
      count += 1;
      acc.resources.push({
        id: subnet.SubnetId ?? "unknown",
        provider: "aws",
        service: "ec2",
        type: "ec2.subnet",
        region,
        name: (subnet.Tags ?? []).find((t) => t.Key === "Name")?.Value ?? subnet.SubnetId ?? "subnet",
        arn: subnet.SubnetArn,
        state: subnet.State,
        attributes: {
          vpcId: subnet.VpcId,
          cidrBlock: subnet.CidrBlock,
          availabilityZone: subnet.AvailabilityZone,
          availabilityZoneId: subnet.AvailabilityZoneId,
          availableIpAddressCount: subnet.AvailableIpAddressCount,
          mapPublicIpOnLaunch: subnet.MapPublicIpOnLaunch,
          defaultForAz: subnet.DefaultForAz,
        },
        discoveredAt,
      });
    }

    const groups = await paginate(async (token) => {
      const res = await ec2.send(
        new DescribeSecurityGroupsCommand({ NextToken: token, MaxResults: 100 }),
      );
      return { items: res.SecurityGroups ?? [], next: res.NextToken };
    });
    for (const group of groups) {
      count += 1;
      acc.resources.push({
        id: group.GroupId ?? "unknown",
        provider: "aws",
        service: "ec2",
        type: "ec2.security-group",
        region,
        name: group.GroupName ?? group.GroupId ?? "sg",
        attributes: {
          description: group.Description,
          vpcId: group.VpcId,
          ingressRules: (group.IpPermissions ?? []).map((rule) => ({
            protocol: rule.IpProtocol,
            fromPort: rule.FromPort,
            toPort: rule.ToPort,
            sources: (rule.IpRanges ?? []).map((r) => `${r.CidrIp ?? ""}`),
            ipv6Sources: (rule.Ipv6Ranges ?? []).map((r) => `${r.CidrIpv6 ?? ""}`),
            groups: (rule.UserIdGroupPairs ?? []).map((g) => g.GroupId),
          })),
          egressRuleCount: (group.IpPermissionsEgress ?? []).length,
        },
        discoveredAt,
      });
    }

    const routeTables = await paginate(async (token) => {
      const res = await ec2.send(
        new DescribeRouteTablesCommand({ NextToken: token, MaxResults: 100 }),
      );
      return { items: res.RouteTables ?? [], next: res.NextToken };
    });
    for (const table of routeTables) {
      count += 1;
      acc.resources.push({
        id: table.RouteTableId ?? "unknown",
        provider: "aws",
        service: "ec2",
        type: "ec2.route-table",
        region,
        name: (table.Tags ?? []).find((t) => t.Key === "Name")?.Value ?? table.RouteTableId ?? "rtb",
        attributes: {
          vpcId: table.VpcId,
          associationCount: (table.Associations ?? []).length,
          routeCount: (table.Routes ?? []).length,
          isMain: (table.Associations ?? []).some(
            (a) => a.Main === true || a.RouteTableId === table.RouteTableId,
          ),
        },
        discoveredAt,
      });
    }

    acc.scans.push({
      service: "ec2",
      region,
      status: errors.length ? "failed" : "ok",
      resourceCount: count,
      message:
        errors.length > 0
          ? `Partial EC2 inventory in ${region}: ${errors.join("; ")}`
          : `EC2 inventory complete for ${region}`,
      errors: errors.length ? errors : undefined,
    });
  }

  private async scanS3(region: string, acc: ScanAccumulator) {
    const s3 = await this.resolveS3(region);
    const discoveredAt = new Date().toISOString();
    const errors: string[] = [];
    let count = 0;

    try {
      const buckets = await paginate(async (token) => {
        const res = await s3.send(new ListBucketsCommand({ ContinuationToken: token }));
        return { items: res.Buckets ?? [], next: res.ContinuationToken };
      });
      for (const bucket of buckets) {
        let bucketRegion = "unknown";
        try {
          const location = await s3.send(
            new GetBucketLocationCommand({ Bucket: bucket.Name }),
          );
          bucketRegion = location.LocationConstraint ?? "us-east-1";
        } catch (error) {
          errors.push(`GetBucketLocation(${bucket.Name}): ${sanitizeError(error)}`);
        }
        count += 1;
        acc.resources.push({
          id: bucket.Name ?? "unknown",
          provider: "aws",
          service: "s3",
          type: "s3.bucket",
          region: bucketRegion,
          name: bucket.Name ?? "unknown",
          state: undefined,
          attributes: {
            creationDate: bucket.CreationDate?.toISOString(),
            region: bucketRegion,
          },
          discoveredAt,
        });
      }
    } catch (error) {
      acc.scans.push({
        service: "s3",
        region,
        status: classifyScan(error),
        resourceCount: 0,
        message: sanitizeError(error),
        errors: [sanitizeError(error)],
      });
      return;
    }

    acc.scans.push({
      service: "s3",
      region,
      status: errors.length ? "failed" : "ok",
      resourceCount: count,
      message:
        errors.length > 0
          ? `Partial bucket inventory in ${region}: ${errors.join("; ")}`
          : `Bucket inventory complete for ${region}`,
      errors: errors.length ? errors : undefined,
    });
  }

  private async scanRds(region: string, acc: ScanAccumulator) {
    const rds = await this.resolveRds(region);
    const discoveredAt = new Date().toISOString();
    const errors: string[] = [];
    let count = 0;

    try {
      const instances = await paginate(async (token) => {
        const res = await rds.send(
          new DescribeDBInstancesCommand({ Marker: token, MaxRecords: 100 }),
        );
        return { items: res.DBInstances ?? [], next: res.Marker };
      });
      for (const db of instances) {
        count += 1;
        acc.resources.push({
          id: db.DBInstanceIdentifier ?? "unknown",
          provider: "aws",
          service: "rds",
          type: "rds.instance",
          region,
          name: db.DBInstanceIdentifier ?? "unknown",
          arn: db.DBInstanceArn,
          state: db.DBInstanceStatus,
          attributes: {
            engine: db.Engine,
            engineVersion: db.EngineVersion,
            instanceClass: db.DBInstanceClass,
            allocatedStorageGiB: db.AllocatedStorage,
            storageType: db.StorageType,
            multiAz: db.MultiAZ,
            publiclyAccessible: db.PubliclyAccessible,
            storageEncrypted: db.StorageEncrypted,
            vpcId: db.DBSubnetGroup?.VpcId,
            subnetGroup: db.DBSubnetGroup?.DBSubnetGroupName,
            securityGroupIds: (db.VpcSecurityGroups ?? []).map((g) => g.VpcSecurityGroupId),
            availabilityZone: db.AvailabilityZone,
            backupRetentionDays: db.BackupRetentionPeriod,
            endpointAddress: db.Endpoint?.Address,
            port: db.Endpoint?.Port,
          },
          discoveredAt,
        });
      }
    } catch (error) {
      acc.scans.push({
        service: "rds",
        region,
        status: classifyScan(error),
        resourceCount: 0,
        message: sanitizeError(error),
        errors: [sanitizeError(error)],
      });
      return;
    }

    acc.scans.push({
      service: "rds",
      region,
      status: errors.length ? "failed" : "ok",
      resourceCount: count,
      message:
        errors.length > 0
          ? `Partial database inventory in ${region}: ${errors.join("; ")}`
          : `Database inventory complete for ${region}`,
      errors: errors.length ? errors : undefined,
    });
  }
}

async function paginate<T>(fetchPage: (token?: string) => Promise<{ items: T[]; next?: string }>) {
  const all: T[] = [];
  let token: string | undefined;
  do {
    const page = await fetchPage(token);
    all.push(...page.items);
    token = page.next;
  } while (token);
  return all;
}

export function classifyScan(error: unknown): ServiceScanResult["status"] {
  const status = httpStatus(error);
  if (status === 401 || status === 403) return "access_denied";
  if (status === 501) return "unsupported";
  return "failed";
}

export function classifyCheck(error: unknown): "fail" | "warn" {
  const status = httpStatus(error);
  if (status === 401 || status === 403) return "warn";
  return "fail";
}

function httpStatus(error: unknown): number | undefined {
  if (error && typeof error === "object") {
    const meta = (error as { $metadata?: { httpStatusCode?: number } }).$metadata;
    if (meta?.httpStatusCode) return meta.httpStatusCode;
    const name = (error as { name?: string }).name ?? "";
    if (name.includes("AccessDenied") || name.includes("Unauthorized")) return 403;
  }
  return undefined;
}

/** Removes anything that could look like a credential from an error message. */
export function sanitizeError(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : JSON.stringify(error);
  return raw
    .replace(/AKIA[0-9A-Z]{16}/g, "[redacted-access-key]")
    .replace(/(aws_secret_access_key|secretAccessKey|password|token)\s*[:=]\s*\S+/gi, "$1=[redacted]")
    .slice(0, 400);
}
