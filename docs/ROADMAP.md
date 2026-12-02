# InfraCloud delivery roadmap

Status legend: **Done** · **In progress** · **Pending** (not started, intentionally not faked)

---

## Stage 1 — Product foundation and AWS discovery milestone — Done

Delivered:

- InfraCloud brand identity: dark navy / electric blue / violet theme tokens
  (`src/app/globals.css`), Inter-free Geist typography, glassmorphism used on panels only.
- Application shell with the full 13-module navigation. Modules that are not implemented are
  labelled **Next** in the sidebar and render an explicit planned-stage screen.- Overview dashboard: connected accounts, discovered resources by type, readiness score,
  high-risk resources, discovery activity, account connection status, quick actions.
  Every number comes from the discovery store; empty state is explicit.
- Cloud account management with four credential modes (AWS CLI profile, ambient environment,
  assume role, static access key), STS identity verification, per-service permission checks,
  connection status, disconnect, audit trail.
- Read-only discovery engine with pagination, regional scans, retries-free deterministic error
  handling, per-scan status classification and discovery timestamps.
- Infrastructure intelligence: explainable readiness score with named factors, the exact
  evidence behind each deduction, and explicit information gaps.
- Architecture explorer: node graph built only from discovered fields, inferred edges drawn
  dashed and labelled as inferred.
- Unit tests (25 across 8 files) covering relationship derivation, readiness scoring,
  secret encryption, AWS discovery with injected clients, risk computation, migration plan
  generation, cost estimation and Terraform generation.

Pending in this stage: nothing blocking. Postgres persistence and multi-tenant auth are
scheduled for Stage 9 as planned.

---

## Stage 2 — Real AWS authentication hardening — Pending

- Per-tenant external-id trust policy generation.
- Credential rotation and expiry handling for assume-role mode.
- Connection test as a reusable pre-flight check inside the discovery job (already partially
  implemented in `testConnection`).

## Stage 3 — Discovery depth — Pending

- Elastic Load Balancers, Auto Scaling groups, Lambda, IAM roles, ElastiCache, Route 53,
  CloudWatch alarms.
- Snapshot history per run so the Architecture Explorer can show change over time. Done:
  snapshot store, drift calculation and the Monitoring module.
- Scheduled discovery via a job queue (Redis + worker) rather than request-time execution.

## Stage 4 — Infrastructure intelligence and relationships — Mostly done

Done: workload classification, readiness scoring, relationship derivation, risk register.
Pending: workload dependency graph from security-group and VPC endpoints, capacity and
storage headroom modelling, compatibility checks for legacy operating systems.

## Stage 5 — Cost intelligence — Done

- AWS Price List Query API integration, per-region rates with a stored pricing timestamp.
- EC2, EBS and RDS cost lines with SKU, source, unit price and quantity per line.
- Assumptions and excluded/missing cost components reported explicitly.
- Optimisation findings, service and region breakdowns.
- Pending: S3, data transfer, support and other ancillary services; existing vs projected
  comparison once billing data is ingested.

## Stage 6 — Migration planning and risk intelligence — Done

- Five-phase plan with entry/exit criteria, activities, downtime, rollback, transfer sizing
  and open questions.
- Risk register with severity, affected resource, evidence, impact and mitigation, plus a
  coverage-gap section and a configuration-review (not full audit) disclaimer.
- Pending: richer wave scheduling and per-application cutover runbooks.

## Stage 7 — AI migration advisor — Done

- Provider abstraction (deterministic local advisor, optional [OI]-compatible HTTP provider)
  behind one interface.
- Grounding context built from the latest snapshot with an explicit known-gaps list; the
  advisor refuses questions the data cannot support.
- Pending: per-tenant token and cost budgets; feature toggleable off.

## Stage 8 — Terraform generation — Done

- Templates for EC2, EBS, S3, RDS and networking from the discovered inventory, emitted as a
  multi-file bundle with a README, variables, outputs and validation findings.
- Never auto-applied; mandatory-review messaging on every download.
- Pending: `terraform fmt` / `terraform validate` in a sandboxed container before download.

## Stage 9 — Reporting, authentication and multi-user — Partially done

Done: report bundle with inventory, coverage, readiness, risks, plan and disclaimers;
JSON, inventory/risk/cost CSV, plain-text and print-ready HTML exports.
Pending: Better Auth + PostgreSQL (Drizzle) with organisation and team scoping, persistent
audit log, true PDF binary generation.

## Stage 10 — Deployment, testing and validation — Partially done

Done: 25 unit tests across 8 files, TypeScript strict typecheck, ESLint flat config, smoke
tests over every page and API route.
Pending: Docker Compose for the app, Postgres and Redis; CI pipeline; security test suite.
Customer validation on the free infrastructure assessment offer.

---

## Architecture decisions

1. **Single Next.js application.** The original plan proposed a separate Python/FastAPI
   backend. The repository contained only a Next.js template, and boto3 is not the only way to
   call AWS. The AWS SDK for JavaScript v3 provides the same read-only APIs inside the existing
   runtime, which removes an entire service, its deployment and its auth boundary — the right
   call for a solo founder on a ₹5,000 budget. The provider interface
   (`src/lib/aws/provider.ts`) keeps the door open for a Python service later.
2. **Provider abstraction first.** Azure and Google Cloud are added as new implementations of
   `CloudProvider`, not as rewrites.
3. **Persistence seam.** `src/lib/store` is a narrow interface today backed by an in-process
   implementation. The Postgres/Drizzle adapter lands in Stage 9 behind the same functions, so
   no caller changes.
4. **Evidence before scores.** Every readiness factor and every risk must name the discovered
   resource and attribute behind it. Information that AWS does not expose (CPU utilisation,
   application dependencies, billing history) is reported as a gap, never estimated.
5. **Read-only until explicitly approved.** No write, delete, deploy or apply operation exists
   anywhere in the codebase.
