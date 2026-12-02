import { AwsProvider, type AwsConnectionConfig } from "./aws-provider";
import { decryptSecret, isEncryptedPayload } from "./crypto";
import type { DiscoveredResource, ResourceRelation } from "./types";
import { store, newId, DEFAULT_ORGANIZATION_ID } from "@/lib/store/memory";
import type { CloudAccount, DiscoveryJob } from "@/lib/store/types";

export function buildRelations(
  resources: DiscoveredResource[],
): ResourceRelation[] {
  const byId = new Map(resources.map((r) => [r.id, r]));
  const relations: ResourceRelation[] = [];

  for (const resource of resources) {
    if (resource.type === "ec2.instance") {
      const attrs = resource.attributes as Record<string, unknown>;
      const subnetId = attrs.subnetId as string | undefined;
      const vpcId = attrs.vpcId as string | undefined;
      if (subnetId && byId.has(subnetId)) {
        relations.push({
          sourceId: resource.id,
          targetId: subnetId,
          type: "instance_in_subnet",
          inferred: false,
          label: "launched in",
        });
      }
      if (vpcId && byId.has(vpcId)) {
        relations.push({
          sourceId: resource.id,
          targetId: vpcId,
          type: "instance_in_vpc",
          inferred: false,
          label: "attached to",
        });
      }
      for (const groupId of (attrs.securityGroupIds as string[] | undefined) ?? []) {
        if (byId.has(groupId)) {
          relations.push({
            sourceId: resource.id,
            targetId: groupId,
            type: "instance_in_security_group",
            inferred: false,
            label: "governed by",
          });
        }
      }
    }

    if (resource.type === "ec2.volume") {
      const attrs = resource.attributes as Record<string, unknown>;
      const instanceId = attrs.attachedInstanceId as string | undefined;
      if (instanceId && byId.has(instanceId)) {
        relations.push({
          sourceId: resource.id,
          targetId: instanceId,
          type: "volume_attached_to",
          inferred: false,
          label: "attached to",
        });
      }
    }

    if (resource.type === "ec2.subnet") {
      const attrs = resource.attributes as Record<string, unknown>;
      const vpcId = attrs.vpcId as string | undefined;
      if (vpcId && byId.has(vpcId)) {
        relations.push({
          sourceId: resource.id,
          targetId: vpcId,
          type: "subnet_in_vpc",
          inferred: false,
          label: "contained in",
        });
      }
    }

    if (resource.type === "ec2.route-table") {
      const attrs = resource.attributes as Record<string, unknown>;
      const vpcId = attrs.vpcId as string | undefined;
      if (vpcId && byId.has(vpcId)) {
        relations.push({
          sourceId: resource.id,
          targetId: vpcId,
          type: "route_table_in_vpc",
          inferred: false,
          label: "routes for",
        });
      }
    }

    if (resource.type === "ec2.security-group") {
      const attrs = resource.attributes as Record<string, unknown>;
      const vpcId = attrs.vpcId as string | undefined;
      if (vpcId && byId.has(vpcId)) {
        relations.push({
          sourceId: resource.id,
          targetId: vpcId,
          type: "security_group_in_vpc",
          inferred: false,
          label: "defined in",
        });
      }
    }

    if (resource.type === "rds.instance") {
      const attrs = resource.attributes as Record<string, unknown>;
      const subnetGroup = attrs.subnetGroup as string | undefined;
      const vpcId = attrs.vpcId as string | undefined;
      if (vpcId && byId.has(vpcId)) {
        relations.push({
          sourceId: resource.id,
          targetId: vpcId,
          type: "database_in_vpc",
          inferred: false,
          label: "running in",
        });
      }
      for (const groupId of (attrs.securityGroupIds as string[] | undefined) ?? []) {
        if (byId.has(groupId)) {
          relations.push({
            sourceId: resource.id,
            targetId: groupId,
            type: "database_in_security_group",
            inferred: false,
            label: "governed by",
          });
        }
      }
      if (subnetGroup) {
        relations.push({
          sourceId: resource.id,
          targetId: subnetGroup,
          type: "database_in_subnet_group",
          inferred: true,
          label: "uses subnet group",
        });
      }
    }
  }

  return relations;
}

export function providerFor(account: CloudAccount): AwsProvider {
  const config: AwsConnectionConfig = {
    mode: account.credentialMode,
    profile: account.profile,
    roleArn: account.roleArn,
    externalId: account.externalId,
  };

  if (account.encryptedCredentials && isEncryptedPayload(account.encryptedCredentials)) {
    const secret = JSON.parse(decryptSecret(account.encryptedCredentials)) as {
      accessKeyId: string;
      secretAccessKey: string;
      sessionToken?: string;
    };
    config.accessKeyId = secret.accessKeyId;
    config.secretAccessKey = secret.secretAccessKey;
    config.sessionToken = secret.sessionToken;
  }

  return new AwsProvider(config);
}

export async function runDiscovery(account: CloudAccount): Promise<DiscoveryJob> {
  const job: DiscoveryJob = {
    id: newId("job"),
    organizationId: account.organizationId,
    accountId: account.id,
    status: "running",
    regions: account.regions,
    services: account.services,
    startedAt: new Date().toISOString(),
    resourceCount: 0,
    scans: [],
  };
  store.saveJob(job);

  try {
    const provider = providerFor(account);
    const { resources, scans } = await provider.discover({
      regions: account.regions,
      services: account.services,
    });

    const relations = buildRelations(resources);
    store.saveSnapshot({
      jobId: job.id,
      accountId: account.id,
      resources,
      relations,
      scannedAt: new Date().toISOString(),
    });

    job.status = "completed";
    job.finishedAt = new Date().toISOString();
    job.resourceCount = resources.length;
    job.scans = scans;
    store.saveJob(job);
    store.addAudit({
      organizationId: account.organizationId,
      actor: "system",
      action: "discovery.completed",
      target: account.id,
      detail: `${resources.length} resources across ${account.regions.length} region(s)`,
    });
    return job;
  } catch (error) {
    job.status = "failed";
    job.finishedAt = new Date().toISOString();
    job.error = error instanceof Error ? error.message : "Unknown discovery error";
    store.saveJob(job);
    store.addAudit({
      organizationId: account.organizationId,
      actor: "system",
      action: "discovery.failed",
      target: account.id,
      detail: job.error,
    });
    return job;
  }
}

export function currentOrganizationId(): string {
  return DEFAULT_ORGANIZATION_ID;
}
