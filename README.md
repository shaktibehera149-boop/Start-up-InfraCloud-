# InfraCloud

**Intelligent Infrastructure. Smarter Cloud Migration.**

InfraCloud is a cloud infrastructure intelligence and migration platform. It discovers real
AWS infrastructure read-only, explains what it found, and turns that evidence into
migration assessments, plans and infrastructure-as-code.

Founder: Shakti Kumar Behera · Category: B2B SaaS (Cloud Infrastructure Intelligence) ·
First provider: AWS (Azure and Google Cloud are designed for, not yet implemented).

---

## Current status — Stages 1, 4, 5, 6, 7, 8 and part of 9 implemented

Implemented and verified in this repository:

| Area | State |
| --- | --- |
| InfraCloud dark premium UI theme, application shell, 13-module navigation | Working |
| Overview dashboard (live metrics from discovered data only) | Working |
| Cloud account management: CLI profile / environment / assume role / static key modes, STS identity verification, permission checks | Working |
| Read-only AWS discovery: EC2 (instances, volumes, VPCs, subnets, security groups, route tables), S3 buckets, RDS instances, with pagination, regional scans and per-service status classification | Working |
| Infrastructure intelligence: explainable readiness score, evidence-backed factors, workload classification with migration strategy | Working |
| Architecture explorer: interactive topology from discovered relationships only | Working |
| Cost intelligence: AWS Price List Query rates, region-aware monthly estimates, per-line SKU/source/unit price, assumptions and missing-component reporting | Working |
| Risk intelligence: evidence-backed risk register, coverage gaps, configuration-review disclaimer | Working |
| Migration planner: five-phase plan with entry/exit criteria, downtime, rollback, transfer sizing, open questions | Working |
| Terraform generator: multi-file HCL for EC2/EBS/S3/RDS/network, review-only, never auto-applied | Working |
| AI migration advisor: grounded in observed facts, refuses unsupported questions, optional external provider | Working |
| Reports: JSON, inventory/risk/cost CSV, plain text and print-ready HTML | Working |
| Monitoring: snapshot history with drift calculation (snapshot-based, not live telemetry) | Working |
| Team & Settings: tenant view, credential posture, audit log | Working |
| Authentication, Postgres persistence, scheduled jobs, live CloudWatch monitoring | **Not implemented** — scheduled for later stages |

Nothing in the UI is faked. Empty states stay empty until a real AWS API response exists, and
every module states the information it could not obtain.

---

## Run it locally

### Requirements

- Node.js 20+ and [Bun](https://bun.sh)
- Python 3.11+ (only for the tooling scripts; not required to run the app)
- An AWS account and the AWS CLI configured with a read-only profile

### 1. Install dependencies

```powershell
cd C:\path\to\infracloud
bun install
```

### 2. Configure the environment

```powershell
copy .env.example .env.local
```

Generate an encryption key (used only if you choose static access keys):

```powershell
$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
[Convert]::ToBase64String($bytes)
```

Paste the result into `INFRACLOUD_ENCRYPTION_KEY` in `.env.local`.

### 3. Create a least-privilege AWS profile (recommended for development)

```powershell
aws configure --profile infracloud-dev
```

Attach this policy to the IAM user of that profile (read-only discovery):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": "sts:GetCallerIdentity", "Resource": "*" },
    { "Effect": "Allow", "Action": ["ec2:Describe*"], "Resource": "*" },
    { "Effect": "Allow", "Action": ["s3:ListAllMyBuckets", "s3:GetBucketLocation"], "Resource": "*" },
    { "Effect": "Allow", "Action": ["rds:Describe*"], "Resource": "*" }
  ]
}
```

### 4. Start the app

```powershell
bun run dev --port 4000
```

Open `http://localhost:4000` — it redirects to `/overview`.

### 5. Connect and discover

1. Open **Cloud Accounts**, label the account, choose credential mode **CLI profile**, enter
   `infracloud-dev`, pick regions and services, then press **Verify and connect**.
2. The connection test calls `sts:GetCallerIdentity` plus one Describe/List call per service so
   you can see exactly which permissions are missing.
3. Press **Discover** (or run discovery from the Discovery page). The scan reports
   `ok`, `access_denied`, `unsupported`, `failed` or `skipped` per service and region.
4. Overview, Intelligence and Architecture Explorer now show only what AWS actually returned.

---

## Verification commands

```powershell
bun run typecheck   # tsc --noEmit
bun run test        # vitest run (25 unit tests)
bun run lint        # eslint
```

---

## Security posture

- Discovery is strictly read-only: only `Describe*`, `List*` and `GetCallerIdentity` calls.
- No secret is ever returned to the browser; static keys are encrypted with AES-256-GCM
  (`src/lib/aws/crypto.ts`) before storage and are never logged.
- Errors are sanitised before display (`sanitizeError` in `src/lib/aws/aws-provider.ts`).
- Security-relevant actions are written to the audit log shown in Team and Settings.
- InfraCloud never creates, modifies or deletes cloud resources, and never applies Terraform.

## Project layout

```
src/
  app/
    (platform)/          # the 13 product modules
    api/                 # route handlers: accounts, discovery, costs, risks, planner,
                         #   terraform, reports, advisor, monitoring, health
  components/
    shell/               # sidebar, topbar, page intro
    infra/               # product UI primitives and charts
  lib/
    aws/                 # provider abstraction, AWS implementation, crypto, discovery engine
    intelligence/        # readiness scoring, workload classification, risks, planner
    cost/                # Price List client and cost estimator
    terraform/           # HCL bundle generator
    reports/             # report builder, print rendering
    ai/                  # grounding context and advisor providers
    analytics/           # dashboard aggregation
    store/               # tenant-scoped persistence seam (in-memory implementation today)
docs/
  ROADMAP.md             # stage-by-stage plan, what is done and what is pending
```

---

## Roadmap

See `docs/ROADMAP.md` for the full ten-stage plan, the security design and the deliberate
"not implemented yet" boundaries.
