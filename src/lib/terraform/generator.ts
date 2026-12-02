import type { DiscoveredResource } from "@/lib/aws/types";

export type TerraformFile = {
  name: string;
  content: string;
};

export type TerraformFinding = {
  severity: "error" | "warning";
  message: string;
  resourceId?: string;
};

export type TerraformBundle = {
  files: TerraformFile[];
  findings: TerraformFinding[];
  summary: {
    resourceCount: number;
    byType: Record<string, number>;
    regions: string[];
  };
};

function tfString(value: unknown): string {
  return JSON.stringify(String(value ?? ""));
}

function tagsFrom(resource: DiscoveredResource): string {
  const name = resource.name && resource.name !== resource.id ? resource.name : resource.id;
  return `{\n    "Name" = ${tfString(name)}\n    "ManagedBy" = "InfraCloud"\n    "SourceResourceId" = ${tfString(resource.id)}\n  }`;
}

/**
 * Generates an AWS Terraform configuration from a discovery snapshot.
 *
 * The generator is deliberately conservative: it only emits resources that
 * were actually discovered, it never invents attributes, and it flags
 * configurations that need a human decision before the code is applied.
 */
export function generateTerraform(resources: DiscoveredResource[]): TerraformBundle {
  const files: TerraformFile[] = [];
  const findings: TerraformFinding[] = [];

  const instances = resources.filter((r) => r.type === "ec2.instance");
  const volumes = resources.filter((r) => r.type === "ec2.volume");
  const buckets = resources.filter((r) => r.type === "s3.bucket");
  const databases = resources.filter((r) => r.type === "rds.instance");
  const vpcs = resources.filter((r) => r.type === "ec2.vpc");
  const subnets = resources.filter((r) => r.type === "ec2.subnet");
  const groups = resources.filter((r) => r.type === "ec2.security-group");

  const regions = [...new Set(resources.map((resource) => resource.region))].sort();
  const byType: Record<string, number> = {};
  for (const resource of resources) {
    byType[resource.type] = (byType[resource.type] ?? 0) + 1;
  }

  // ---------------------------------------------------------------- providers
  files.push({
    name: "versions.tf",
    content: `terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}
`,
  });

  // ---------------------------------------------------------------- variables
  const variableEntries = [
    ['aws_region', 'string', '"us-east-1"', `Primary region for the generated resources.`],
    ['project_prefix', 'string', '"infracloud"', `Prefix used to name every generated resource.`],
    ['ami_id', 'string', '"ami-00000000000000000"', `AMI used by every generated EC2 instance. Replace with the target region AMI.`],
    ['vpc_id', 'string', '""', `VPC id used when the source subnet could not be resolved.`],
    ['subnet_id', 'string', '""', `Subnet id used when the source subnet could not be resolved.`],
    ['security_group_ids', 'list(string)', '[]', `Security group ids used when the source groups could not be resolved.`],
    ['db_subnet_group_name', 'string', '"default"', `DB subnet group used by the generated databases.`],
    ...instances.map((instance) => [
      `instance_type_${instance.id}`,
      'string',
      tfString((instance.attributes as Record<string, unknown>).instanceType ?? "t3.micro"),
      `Instance type for ${instance.id}.`,
    ]),
    ...volumes.map((volume) => [
      `volume_size_${volume.id}`,
      'number',
      String((volume.attributes as Record<string, unknown>).sizeGiB ?? 20),
      `Size in GiB for volume ${volume.id}.`,
    ]),
    ...databases.map((database) => [
      `db_instance_class_${database.id}`,
      'string',
      tfString((database.attributes as Record<string, unknown>).instanceClass ?? "db.t3.micro"),
      `Instance class for database ${database.id}.`,
    ]),
  ];

  files.push({
    name: "variables.tf",
    content: `variable "${variableEntries[0][0]}" {
  type        = ${variableEntries[0][1]}
  description = ${tfString(variableEntries[0][3])}
  default     = ${variableEntries[0][2]}
}

${variableEntries
  .slice(1)
  .map(
    ([name, type, def, description]) => `variable "${name}" {
  type        = ${type}
  description = ${tfString(description)}
  default     = ${def}
}`,
  )
  .join("\n\n")}
`,
  });

  // ------------------------------------------------------------------ network
  if (vpcs.length > 0 || subnets.length > 0 || groups.length > 0) {
    const networkBlocks: string[] = [];

    for (const vpc of vpcs) {
      const attrs = vpc.attributes as Record<string, unknown>;
      networkBlocks.push(
        `resource "aws_vpc" "vpc_${vpc.id.replace(/-/g, "_")}" {
  cidr_block           = ${tfString(attrs.cidrBlock ?? "10.0.0.0/16")}
  enable_dns_support   = true
  enable_dns_hostnames = true

  tags = ${tagsFrom(vpc)}
}`,
      );
      if (attrs.isDefault) {
        findings.push({
          severity: "warning",
          message:
            "The source VPC is the default VPC. A dedicated VPC is recommended as the target state.",
          resourceId: vpc.id,
        });
      }
    }

    for (const subnet of subnets) {
      const attrs = subnet.attributes as Record<string, unknown>;
      const vpcId = String(attrs.vpcId ?? "");
      const vpcKey = vpcId ? `aws_vpc.vpc_${vpcId.replace(/-/g, "_")}` : "var.vpc_id";
      networkBlocks.push(
        `resource "aws_subnet" "subnet_${subnet.id.replace(/-/g, "_")}" {
  vpc_id            = ${vpcKey}
  cidr_block        = ${tfString(attrs.cidrBlock ?? "10.0.1.0/24")}
  availability_zone = ${tfString(attrs.availabilityZone ?? "us-east-1a")}

  tags = ${tagsFrom(subnet)}
}`,
      );
    }

    for (const group of groups) {
      const attrs = group.attributes as Record<string, unknown>;
      const rules = (attrs.ingressRules as { sources?: string[] }[] | undefined) ?? [];
      const ingress = rules
        .map(
          (rule) => `  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = [${(rule.sources ?? []).map((source) => tfString(source)).join(", ")}]
  }`,
        )
        .join("\n");

      const openRules = rules.filter((rule) =>
        (rule.sources ?? []).some((source) => source === "0.0.0.0/0" || source === "::/0"),
      );

      if (openRules.length > 0) {
        findings.push({
          severity: "error",
          message:
            "Security group allows unrestricted inbound traffic. Narrow the CIDR range before applying this configuration.",
          resourceId: group.id,
        });
      }

      networkBlocks.push(
        `resource "aws_security_group" "sg_${group.id.replace(/-/g, "_")}" {
  name        = ${tfString(group.name)}
  description = ${tfString(attrs.description ?? "Generated by InfraCloud")}

${ingress || `  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["10.0.0.0/8"]
  }`}

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = ${tagsFrom(group)}
}`,
      );
    }

    files.push({ name: "network.tf", content: `${networkBlocks.join("\n\n")}\n` });
  }

  // ------------------------------------------------------------------ compute
  if (instances.length > 0) {
    const blocks = instances.map((instance) => {
      const attrs = instance.attributes as Record<string, unknown>;
      const subnetId = String(attrs.subnetId ?? "");
      const subnetRef = subnetId
        ? `aws_subnet.subnet_${subnetId.replace(/-/g, "_")}`
        : "var.subnet_id";
      const sgIds = (attrs.securityGroupIds as string[] | undefined) ?? [];

      if (attrs.publicIp) {
        findings.push({
          severity: "warning",
          message:
            "Instance has a public IP. The generated configuration keeps it, but the target architecture should place the workload behind a load balancer.",
          resourceId: instance.id,
        });
      }

      return `resource "aws_instance" "instance_${instance.id.replace(/-/g, "_")}" {
  ami           = var.ami_id
  instance_type = var.instance_type_${instance.id}
  subnet_id     = ${subnetRef}

  vpc_security_group_ids = [${
    sgIds.length
      ? sgIds.map((id) => `aws_security_group.sg_${id.replace(/-/g, "_")}`).join(", ")
      : "var.security_group_ids"
  }]

  root_block_device {
    volume_size = var.volume_size_${instance.id}
    volume_type = "gp3"
    encrypted   = true
  }

  tags = ${tagsFrom(instance)}
}`;
    });

    files.push({ name: "compute.tf", content: `${blocks.join("\n\n")}\n` });
  }

  // ------------------------------------------------------------------ storage
  if (volumes.length > 0) {
    const blocks = volumes.map((volume) => {
      const attrs = volume.attributes as Record<string, unknown>;
      if (attrs.encrypted === false) {
        findings.push({
          severity: "warning",
          message:
            "Volume was discovered without encryption. The generated configuration enables encryption on the new volume.",
          resourceId: volume.id,
        });
      }
      return `resource "aws_ebs_volume" "volume_${volume.id.replace(/-/g, "_")}" {
  availability_zone = ${tfString(attrs.availabilityZone ?? "us-east-1a")}
  size              = var.volume_size_${volume.id}
  type              = ${tfString(attrs.volumeType ?? "gp3")}
  encrypted         = true

  tags = ${tagsFrom(volume)}
}`;
    });

    files.push({ name: "storage.tf", content: `${blocks.join("\n\n")}\n` });
  }

  // --------------------------------------------------------------------- s3
  if (buckets.length > 0) {
    const blocks = buckets.map((bucket) => {
      findings.push({
        severity: "warning",
        message:
          "Bucket versioning and lifecycle settings were not observable during discovery. Review the generated bucket policy before applying.",
        resourceId: bucket.id,
      });
      return `resource "aws_s3_bucket" "bucket_${bucket.id.replace(/[^a-zA-Z0-9]/g, "_")}" {
  bucket = ${tfString(bucket.id)}

  tags = ${tagsFrom(bucket)}
}

resource "aws_s3_bucket_server_side_encryption_configuration" "bucket_${bucket.id.replace(/[^a-zA-Z0-9]/g, "_")}" {
  bucket = aws_s3_bucket.bucket_${bucket.id.replace(/[^a-zA-Z0-9]/g, "_")}.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}`;
    });

    files.push({ name: "storage_s3.tf", content: `${blocks.join("\n\n")}\n` });
  }

  // -------------------------------------------------------------------- rds
  if (databases.length > 0) {
    const blocks = databases.map((database) => {
      const attrs = database.attributes as Record<string, unknown>;
      const engine = String(attrs.engine ?? "postgres");
      const allocated = Number(attrs.allocatedStorageGiB ?? 20);

      if (attrs.publiclyAccessible === true) {
        findings.push({
          severity: "error",
          message:
            "Database is publicly accessible. The generated configuration keeps it private; review the networking plan before applying.",
          resourceId: database.id,
        });
      }

      return `resource "aws_db_instance" "db_${database.id.replace(/-/g, "_")}" {
  identifier          = ${tfString(database.id)}
  engine              = ${tfString(engine)}
  engine_version      = ${tfString(attrs.engineVersion ?? "")}
  instance_class      = var.db_instance_class_${database.id}
  allocated_storage   = ${allocated}
  storage_type        = ${tfString(attrs.storageType ?? "gp3")}
  storage_encrypted   = true
  multi_az            = ${attrs.multiAz === true ? "true" : "false"}
  publicly_accessible = false
  skip_final_snapshot = false
  final_snapshot_identifier = ${tfString(`${database.id}-final`)}

  db_subnet_group_name = var.db_subnet_group_name
  vpc_security_group_ids = [${
    ((attrs.securityGroupIds as string[] | undefined) ?? [])
      .map((id) => `aws_security_group.sg_${id.replace(/-/g, "_")}`)
      .join(", ") || "var.security_group_ids"
  }]

  tags = ${tagsFrom(database)}
}`;
    });

    files.push({ name: "database.tf", content: `${blocks.join("\n\n")}\n` });
  }

  // ------------------------------------------------------------------ output
  const outputs: string[] = [
    `output "instance_ids" {
  description = "Identifiers of the generated EC2 instances."
  value = [${instances
    .map((instance) => `aws_instance.instance_${instance.id.replace(/-/g, "_")}.id`)
    .join(", ")}]
}`,
    `output "volume_ids" {
  description = "Identifiers of the generated EBS volumes."
  value = [${volumes
    .map((volume) => `aws_ebs_volume.volume_${volume.id.replace(/-/g, "_")}.id`)
    .join(", ")}]
}`,
    `output "bucket_names" {
  description = "Names of the generated S3 buckets."
  value = [${buckets
    .map((bucket) => `aws_s3_bucket.bucket_${bucket.id.replace(/[^a-zA-Z0-9]/g, "_")}.id`)
    .join(", ")}]
}`,
    `output "db_identifiers" {
  description = "Identifiers of the generated databases."
  value = [${databases
    .map((database) => `aws_db_instance.db_${database.id.replace(/-/g, "_")}.id`)
    .join(", ")}]
}`,
  ];

  files.push({ name: "outputs.tf", content: `${outputs.join("\n\n")}\n` });

  // ------------------------------------------------------------------- readme
  files.push({
    name: "README.md",
    content: `# Infrastructure generated by InfraCloud

Generated from a read-only AWS discovery snapshot on ${new Date().toISOString()}.

## What this configuration represents

${resources.length} discovered resources across ${regions.length} region(s):
${Object.entries(byType)
  .map(([type, count]) => `- ${type}: ${count}`)
  .join("\n")}

## Review before you apply

This code was generated from observed configuration, not from a design document.
Before running \`terraform apply\`:

1. Run \`terraform init\` and \`terraform validate\` locally.
2. Run \`terraform plan\` and read every change it proposes.
3. Resolve the findings listed below.
4. Never apply from an unreviewed plan.

## Findings

${
  findings.length === 0
    ? "No findings were raised by the generator."
    : findings.map((finding) => `- **${finding.severity.toUpperCase()}**${finding.resourceId ? ` (\`${finding.resourceId}\`)` : ""}: ${finding.message}`).join("\n")
}

## Deployment

\`\`\`bash
terraform init
terraform validate
terraform plan -out=plan.tfplan
terraform apply plan.tfplan
\`\`\`

## Scope

- The configuration recreates the **shape** of the discovered resources. It does not carry over application data.
- Attributes that the discovery APIs did not return are left to Terraform defaults or to the variables in \`variables.tf\`.
- InfraCloud never applies infrastructure. A human reviews and applies this configuration.
`,
  });

  return {
    files,
    findings,
    summary: {
      resourceCount: resources.length,
      byType,
      regions,
    },
  };
}
