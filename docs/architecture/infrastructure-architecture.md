# Doshka infrastructure architecture

The approved target extends [System Architecture](system-architecture.md) SA-008. A browser runs the React application and calls one NestJS Backend. The Backend owns business operations, scheduled work and access to PostgreSQL and email. Only a separately authorized migration process changes the schema. Humans control Production releases and recovery.

The diagrams and operating procedures describe the target. [Repository evidence](#repository-evidence-and-open-risks) describes the checkout. No live provider configuration, subscription entitlement or operational result has been verified.

## Environment isolation

| Boundary | Local | Test and CI | Preview (optional) | Production |
|---|---|---|---|---|
| Frontend | React via Vite | Disposable build or browser harness | Isolated review build | Vercel SPA |
| Backend | Compose NestJS | Disposable per run | Dedicated non-production API | Render NestJS |
| Database | Persistent local PostgreSQL | Fresh PostgreSQL per run | Isolated review database | Neon PostgreSQL |
| Email | Mailpit (managed) or temporary files (manual) | Fake or capture | Capture only | Resend |
| Credentials | Developer-local | Run-specific | Review-scoped | Protected live service identities |
| Data ownership | Developer, synthetic | Test runner, fixtures | Review owner, synthetic | Customer data under restricted custody |
| DB roles | Local Runtime and Migration | Test Runtime and Migration, separate fixture setup | Review Runtime and Migration | Restricted Runtime, gated Migration |
| Migrations | Developer after target check | Harness on disposable DB | Authorized review provisioning | Approved release operator or gated job |
| Observability | Redacted local logs | Sanitized test artifacts | Separate review telemetry | Provider logs, Sentry and uptime |
| External effects | Capture, controlled exception below | Block live delivery and integrations | Block live effects | Authorized business effects |
| Deployment rights | Developer starts services | Runner owns run | Authorized review pipeline | Explicit human release approval |
| Developer operations | Build, seed, validate | Create, test, dispose owned runs | Review synthetic flows | Only separately authorized operators |
| AI-agent operations | Authorized local work below | Owned disposable targets | No remote operations | No autonomous access or changes |

**INFRA-009 — Preview.** Preview is optional and creates no permanent Staging commitment. Before publishing, verify the actual built API URL, redirects, callback and cookie scope, allowed origins, isolated credentials, database, telemetry and outbound delivery. Keep Preview origins out of Production trust lists. Reject inherited live defaults and shared Production sessions. Disable deployment if any dependency is missing, ambiguous or points to Production. Recheck on rebuild and retire review resources with their owner.

## Local development

The [managed Local setup contract](../development/environment-configuration.md#managed-local-setup-contract) defines the Local-only credential store and approval boundaries. Config-only setup binds a private credential record to the checkout, daemon, and Compose project. The common Compose topology has separate manual and managed bindings. Managed startup verifies the retained cluster, schema history and Runtime access before starting the applications. Database helpers, application shells, the pgAdmin launcher and destructive volume maintenance remain exclusive to manual installations. `docker:doctor` reports prerequisite and Docker metadata checks. Effective database identity, privileges, and schema readiness require separate verification.

**INFRA-001 — Compose.** Use the same root workspace lockfile, Compose services and validation sequence for developers and authorized agents. Keep source mounts separate from database storage. Restrict published development ports to local access. Enable administration tooling only when needed.

```mermaid
flowchart LR
  Browser --> Web
  Browser --> API
  subgraph Compose
    Web[React and Vite]
    API[NestJS] --> DB[PostgreSQL]
    API --> Mail[Managed Mailpit or manual temporary files]
    Admin[Optional pgAdmin] --> DB
    LocalMigration[Local Migration role] --> DB
    DB --> Volume[Persistent local volume]
  end
```

1. Select Local explicitly. Prepare untracked settings from reviewed placeholders, verify targets and mail capture, and identify existing volumes and their owner. Stop if the database or outbound effects are uncertain.
2. Build from the repository root, start PostgreSQL and wait for readiness. Review pending migrations and preservation needs before applying approved changes with Local Migration. Seed only the intended development dataset with repeatable synthetic records. Preserve unrelated rows.
3. Start the API in capture mode and start Vite as needed. Managed startup waits for Mailpit. A manual API creates its temporary mailbox during initialization. Check readiness and follow the [Local Compose smoke test](../development/environment-configuration.md#local-compose-email-smoke-test). Run workspace lint and builds, then use the disposable test path below. Record revision, checks and sanitized failures.
4. Stop services while retaining data. Treat both database and administration volumes as valuable. Obtain explicit confirmation of the exact target and preservation plan before any destructive operation.

**INFRA-003 — Email.** Route ordinary development mail into Mailpit or equivalent with no forwarding. Automated tests use fakes or capture. Only a separately authorized integration check may use live Resend outside Production. Require non-production credentials, synthetic content, an explicit recipient allowlist and bounded sends. Return to capture afterward. Never fall back to live mail on capture failure.

## Test infrastructure

**INFRA-002 — Disposable services.** Use this lifecycle locally and in CI. Give each parallel run unique resources, ports, network and credentials. Deny access to live services and developer volumes. A different database name alone cannot establish isolation.

```mermaid
flowchart LR
  Runner[Local or CI runner] --> Setup[Disposable environment]
  Setup --> Migration[Test Migration]
  Migration --> DB[Fresh PostgreSQL]
  Setup --> Fixtures[Synthetic fixtures]
  Fixtures --> DB
  Setup --> UI[Browser tests]
  UI --> API[Test Backend]
  API -->|Runtime| DB
  API --> Fake[Captured mail]
  Setup --> Policies[RLS tests as Runtime]
  Policies --> DB
```

Wait for PostgreSQL, apply migrations, then load deterministic identities, memberships, private data and lifecycle states with controlled time. Exercise empty installs and upgrades from representative synthetic prior schemas. Compare constraints, row relationships, permissions and preserved data. Run unit, integration, browser and independent PostgreSQL isolation suites. Test both authorized outcomes and denial across Workspaces, removed Memberships and user-private records. Never use fixture privileges for assertions about Runtime.

On success, cancellation or failure, retain sanitized results and dispose only of resources proven to belong to that run. Quarantine ambiguous leftovers for owner review. Never use a developer database as a fallback.

## Production topology

**INFRA-008 — Approved releases.** Deploy only an approved release branch revision after required checks, human review and explicit release approval. A merge, successful build or provider hook alone cannot authorize deployment.

```mermaid
flowchart LR
  Browser -->|HTTPS assets| Vercel[Vercel SPA]
  Browser -->|HTTPS API| Render[Render Backend and jobs]
  Render -->|Runtime pool| Neon[Neon PostgreSQL]
  Release[Controlled Migration step] -->|Migration connection| Neon
  Render --> Resend[Resend transactional mail]
  Browser -->|Frontend errors| Sentry
  Render -->|Backend errors| Sentry
  Monitor[Independent uptime] --> Vercel
  Monitor --> Render
```

Verify domains, HTTPS termination, trusted proxies and browser site relationships in isolated equivalents. Use explicit credentialed CORS origins, CSRF protections and narrowly scoped Secure, HttpOnly refresh cookies. Verify SameSite behavior, refresh and clearing across redirects and the [API](api-architecture.md) transition to `/api/v1`. No browser receives database or mail authority.

## Configuration and secrets

**INFRA-004 — Validated configuration.** Application owners define a typed contract per entry point. Operations owns environment bindings and release access. Validate before builds that embed settings, before accepting traffic or scheduling work, and before migrations. Parse booleans strictly, bound ports and durations, validate URLs and cross-check environment, origin, TLS and role. Fail closed with setting names and safe reasons only.

| Consumer | Required for the selected mode | Optional or conditional |
|---|---|---|
| Frontend | Public API base and environment identity | Public app metadata and browser telemetry identifier |
| Backend | Environment, listener, approved origins, cookie policy, authentication keys and lifetimes, Runtime target and TLS policy, mail mode | Capture endpoint for capture mode, sender and delivery key for live delivery, Production telemetry configuration |
| Migration | Explicit environment, separate Migration target and role, verified transport policy and migration artifact | Reviewed execution limits |
| Local tooling | Service bindings and local database initialization settings | Administration credentials only when enabled |

**INFRA-005 — Secrets.** Treat all Vite build inputs exposed to client code as public. Give each process only its own settings. Maintain placeholder-only examples alongside the untracked Compose, Backend and Frontend files, documenting required modes, types and safe defaults. Exclude secrets from build contexts, layers, bundles, history, caches, logs, documentation and agent output. Keep server credentials in protected environment-specific provider storage. Untrusted PRs receive no release secrets. Bind any protected CI credentials only to the approved job, with Migration credentials unavailable to runtime and build jobs.

On suspected exposure, restrict access, revoke and rotate affected credentials, replace dependent bindings, invalidate affected sessions where appropriate, verify old access fails and review history, artifacts and access records under incident controls. Track remediation separately without copying values.

**INFRA-006 — Target safety.** Compare the requested environment with approved non-secret project, endpoint, database, role and resource ownership metadata before connecting or changing state. Check effective identity before writes. Reject mismatches, implicit Production defaults and unexpected privileges. Require separate authorization for destructive work on a confirmed target. Never print resolved environment files or connection strings.

## Release and failure decisions

```mermaid
flowchart TD
  Local[Local validation] --> PR[PR tests and builds]
  PR --> Gates[Security and architecture checks]
  Gates --> Review[Human review and migration plan]
  Review --> Approval{Release approved?}
  Approval -->|No| Stop[Hold release]
  Approval -->|Yes| Schema[Controlled migration if needed]
  Schema -->|Verified| API[Deploy Backend]
  Schema -->|Failure| Hold[Stop rollout and assess data]
  API -->|Ready| UI[Deploy Frontend]
  UI --> Smoke[Health and smoke tests]
  Smoke --> Watch[Monitor release]
  API -->|Failure| Decide[Human recovery decision]
  Smoke -->|Failure| Decide
  Watch -->|Regression| Decide
  Hold --> Decide
  Decide --> App[Compatible release or forward fix]
  Decide --> Data[Separately approved database recovery]
```

1. After local validation, run isolated PR checks on the candidate revision. Verify both builds and lint, test critical flows and migration upgrades, scan dependencies and secret exposure, and check module boundaries, authorization, RLS and public bundle contents. Block promotion on missing or failed required evidence.
2. Review the diff, artifacts, configuration scope, schema compatibility, recovery evidence and smoke plan. Record approver, approved revision, deployment order and stop conditions. Recheck changed candidates. Prevent independent provider deployments from bypassing approval.
3. Run the controlled schema step before dependent code. Verify the Backend with existing clients before publishing the Frontend. Account for cached clients and overlapping Backend versions. Stop on readiness failure.
4. Verify both public surfaces, expected API responses, an approved synthetic identity and scoped read, and denial of unauthorized access without contacting real users. Compare errors, latency and job health to baseline. Record results and release identifiers.

**INFRA-011 — Rollback.** On regression, pause promotion and determine affected versions, writes and schema state. A human authorizes restoring compatible application artifacts or a reviewed forward fix. Check old code against current data and surviving clients first. Repeat health checks and monitoring. Application rollback never implies a down migration or database restore.

## Database connectivity and migrations

**INFRA-007 — Connection boundaries.** Bound the aggregate Runtime pool across replicas, jobs and rolling deployments, reserving capacity for administration and Migration. Verify provider limits, pooling mode, transaction affinity, driver behavior, timeouts and TLS certificate and hostname validation on both paths before implementation. Use a separately controlled Migration connection with scoped DDL privileges. Runtime must not own protected tables, bypass RLS, assume Migration or change schema.

See [database role provisioning and recovery](../development/database-role-provisioning.md) for the current application grant requirements, transition prerequisites, and verification gaps.

Authenticate and authorize scope server-side. Start a transaction, set transaction-local identity and scope from trusted inputs and propagate only that transaction's EntityManager through nested work. Enforce membership and resource policy alongside PostgreSQL RLS from first Workspace persistence (SECARCH-009). Deny missing or invalid context. Commit or roll back before pool return, discarding uncertain connections. Alternate users and restricted jobs on one reused connection after success, rollback and exception. Verify direct reads, inserts, updates across scopes and deletes under actual Runtime privileges.

**INFRA-010 — Schema changes.** Disable Production synchronization. Review explicit TypeORM migrations for lock duration, transaction support, partial completion, backfill cost, row preservation, constraints and policies. Rehearse with isolated data and record expected before and after checks. Expand compatibly, backfill in resumable batches, validate and switch consumers. Delay incompatible removal until old clients, jobs and rollback versions no longer depend on it.

Confirm a usable recovery point and a named operator. Serialize migration runs, check applied history against the approved artifact and verify resulting schema, counts, invariants and RLS before proceeding. On interruption stop competing changes, preserve sanitized evidence and compare committed state with migration history. Resume only proven safe steps or approve a corrective migration. Escalate uncertain integrity to recovery review. Never blindly rerun or revert.

## Backup and recovery

**INFRA-012 — Recovery objectives.** Target **RPO ≤ 24 hours** of data loss and **RTO ≤ 4 hours** to restore service. Validate managed recovery coverage, retention, restore granularity, access and elapsed time. Add encrypted, independently protected backups according to failure risks and any coverage gaps. Restrict restore access, monitor backup failures and recovery-point age, and review protection after plan or schema changes.

1. Regularly exercise restoration and repeat after material changes. Use a restricted recovery environment with Production-grade controls, isolated from development and CI. Suppress jobs and outbound mail.
2. During an incident, contain writes, preserve current state and identify the last consistent point. Assess lost writes and reconciliation options. Obtain separate recovery approval before restoring into an isolated target.
3. Verify schema, business invariants, permissions, RLS, session revocations, compatible application versions and smoke checks. Reconcile later changes and prevent repeated external effects. Authorize cutover explicitly, monitor and resume jobs deliberately.
4. Record disruption time, latest recovered consistent write and verified service restoration time. Compare the lost interval and full outage including detection, decisions and validation against both objectives. Record gaps, owners and retest results. Backup creation alone proves neither target.

## Observability and incident response

**INFRA-013 — Health.** Liveness checks that the process can respond without depending on external services. Readiness checks initialization and bounded access to essential dependencies such as PostgreSQL. Withhold traffic while unready. Return minimal status only, keeping dependency details private. A passing probe does not replace release smoke tests.

**INFRA-014 — Signals and ownership.** Frontend and Backend owners triage Sentry errors by release and environment. Operations correlates provider deployment and service logs with independent HTTPS checks of the SPA and API. Track the initial 99.5% monthly availability objective separately from individual recovery exercises.

```mermaid
flowchart LR
  SPA[Frontend] --> Sentry
  API[Backend and jobs] --> Sentry
  API --> Logs[Structured provider logs]
  Probes[Independent web and API probes] --> Alerts[Operator alerts]
  Sentry --> Alerts
  Logs --> Alerts
  Backup[Backup and restore checks] --> Alerts
  Alerts --> Triage[Incident owner]
  Triage --> Release[Release operator]
  Triage --> Approval[Database recovery approval]
  Approval --> Restore[Restricted restore and validation]
  Restore --> Verify[Service verification]
  Release --> Verify
```

- Emit structured timestamp, severity, service, environment, release, route template, outcome, duration and bounded correlation ID. Generate or validate IDs at ingress and propagate through responses, related events and jobs. Record authentication failures, revocations, authorization denials and privileged changes with minimal actor references.
- Allowlist fields and scrub before export, including Sentry breadcrumbs, exception context and provider access logs. Exclude cookies, credentials, tokens, raw URLs with proofs, request bodies, private content and unnecessary personal data. Restrict telemetry access.
- Measure browser p75 LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1. Track API p95 reads ≤ 300 ms, writes and search ≤ 500 ms by operation. Record workload, dataset, cold starts and measurement boundaries before judging performance.
- Route outages, readiness failures, error or latency regressions, suspicious security events, overdue jobs and recovery gaps to an accountable operator. Establish impact and timeline, correlate releases and requests, contain harm, choose the approved recovery path and verify recovery independently. Preserve sanitized evidence and assign follow-up actions.

## Background processing

**INFRA-015 — Backend scheduling.** Run approved tasks inside the Backend initially. Enforce expiry during use even when cleanup is late. Recheck eligibility atomically against concurrent renewal, acceptance, cancellation or restoration.

| Task | Operational rule |
|---|---|
| Sessions and tokens | Reject expired or revoked authority immediately. Retain evidence needed for replay detection and remove only eligible records under approved policy. |
| Workspace Invitations | Enforce seven-day expiry and skip superseded or completed requests. |
| Ownership Transfers | Enforce 24-hour expiry without changing ownership on timeout. |
| Soft deletion | Protect the 30-day restoration window for Workspaces, Projects and Issues. ISL-011 separately protects 30 days for account recovery. Neither window establishes irreversible purge authority or audit retention. |
| Other approved schedules | Define scope, due criteria, retry safety and responsible owner before enabling. |

Use narrow system policies with explicit job and tenant scope per transaction. Never grant blanket RLS bypass. Coordinate replicas with an exclusive claim or lease and guard against stale owners. Process bounded batches with durable progress and idempotent transitions. Deduplicate effects across retries. After restart or a missed run, scan overdue eligible work, reclaim abandoned claims safely and resume from committed progress. Back off transient failures, bound retries and escalate persistent failures with sanitized counts, lag and last success. Consider workers or queues only when measured contention, durability or scaling needs justify them.

## Proposed AI-agent boundaries

Within explicit authorization, agents may start local services, run reviewed migrations on verified isolated targets, create and dispose of their own ephemeral test databases, run automated checks, inspect non-sensitive logs and verify captured mail using synthetic data. Stop on unknown ownership, unexpected connectivity or secret exposure.

Agents must not autonomously access real Production data, retrieve or disclose Production secrets, migrate, deploy or roll back Production, change remote infrastructure, send uncontrolled external mail, reset potentially valuable databases or delete persistent volumes. A local script name grants no authority over its downstream effects.

## Repository evidence and open risks

Static observations only. No standalone infrastructure or configuration audit report was located in the checkout. Preserve the findings in [Security Architecture](security-architecture.md) and [Data Architecture](data-architecture.md). Reconcile external audit IDs when supplied. No finding is closed here.

| Evidence | Difference or risk |
|---|---|
| [Compose](../../infrastructure/docker-compose.yml), [API image](../../infrastructure/docker/webApi.Dockerfile) and [client image](../../infrastructure/docker/webClient.Dockerfile) | Node 20 development images, source mounts, PostgreSQL 16 with readiness dependency, pgAdmin and named db_data and pgadmin_data volumes exist. Compose derives container names from the project. Published ports bind to loopback, and the fixed Local application ports require separate network isolation for parallel full stacks. [Email wiring](../../webApi/src/infrastructure/email/email.module.ts) selects persistent [Mailpit](../../infrastructure/docker-compose.managed.yml) for Managed Local, a private temporary mailbox for manual Local, a fake or private capture for Test, and Resend for Production. See the [inspection procedure](../development/environment-configuration.md#inspect-local-authentication-email). |
| Ignored infrastructure/.env, webApi/.env.backend and webClient/.env.frontend | The [configuration contract](../development/environment-configuration.md) links placeholder examples. Both Compose builds use the repository root with separate [API](../../infrastructure/docker/webApi.Dockerfile.dockerignore) and [Frontend](../../infrastructure/docker/webClient.Dockerfile.dockerignore) allowlists. The [root policy](../../.dockerignore) is the fallback. Compose injects service-specific values. Local loaders read mounted files and prioritize process settings. Build exclusions do not restrict runtime mounts. The tracked pgAdmin pgpass path still requires separate exposure review. No credential contents assessed. |
| [Root scripts](../../package.json) | The Local runner pins the base Compose file and project, validates Local target inputs and uses the `database` service key for the manual installation’s database shell. Ordinary startup excludes the migration overlay. Shutdown preserves named volumes. The manual-only maintenance command requires interactive volume-removal confirmation. See the [Local Docker commands](../development/environment-configuration.md#local-docker-commands). |
| [Runtime](../../webApi/src/infrastructure/config/typeorm.config.ts) and [Migration](../../webApi/src/infrastructure/config/typeorm-data-source.ts) | Runtime requires `DATABASE_URL` and Migration requires `MIGRATION_DATABASE_URL`. Both validate targets, disable synchronization and request certificate verification when TLS is enabled. The [role provisioning guide](../development/database-role-provisioning.md#restrictions-and-evidence) records disposable role and TLS evidence. Effective identities and TLS negotiation on deployed targets and tenant RLS enforcement remain unverified. Mandatory channel binding blocks the existing Neon configuration. |
| [PR checks](../../.github/workflows/pr-checks.yml), [Frontend scripts](../../webClient/package.json), [Backend scripts](../../webApi/package.json) | PRs to dev and main install, lint and build on Node 20. Both jobs run focused configuration tests. The frontend build uses a synthetic Test origin. Backend lint can rewrite files. No disposable PostgreSQL, migration rehearsal or release gate shown in this workflow. |
| [Cleanup service](../../webApi/src/infrastructure/cleanup/cleanup.service.ts) | Daily Kyiv-time transaction removes qualifying session and token rows older than seven days by creation time. Verify retention, concurrent execution, missed runs and error redaction. This schedule establishes no general purge policy. |
| [Vercel rewrite](../../webClient/vercel.json) | SPA routing alone proves no deployment. Verify release triggers, branch protections, Preview isolation, deployed auth behavior, domains, provider plans, runtime limits, database roles and pooling, backup coverage, restore timing, health routing, Sentry and alert delivery before relying on them. |

## Traceability and deferred decisions

The [product requirements](../product/non-functional-requirements.md) define the objectives. The [principles](principles.md) and [product scope](../product/scope.md) constrain implementation.

| Decisions | Requirements and verification |
|---|---|
| INFRA-001–003, INFRA-009 | NFR-SEC-011, NFR-TST-001–002, NFR-DAT-006. Demonstrate isolated services, captured mail and Preview rejection on unsafe bindings. |
| INFRA-004–007 | NFR-SEC-004, 009–011 and Security ARLS-001–006, 010. Test invalid configuration, public bundle contents, role denial and pool reuse. |
| INFRA-008, INFRA-010–011 | NFR-SEC-012, NFR-DAT-001–003 and DA-014. Rehearse upgrades, approval gates and compatible application recovery. |
| INFRA-012 | NFR-REC-001–002 and NFR-DAT-004–006. Retain timed restoration evidence. |
| INFRA-013–014 | NFR-OBS-001–005, NFR-AVL-001 and NFR-PERF-001–002. Verify redacted alerts, probes and representative browser and API measurements. |
| INFRA-015 | NFR-REL-001–004, ARLS-006, 008–009 and [BR-DEL-001](../product/business-rules.md). Test duplicate runs, restart and expiry races. |

[Backend](backend-architecture.md) and [Frontend](frontend-architecture.md) boundaries remain in force. Follow the [development workflow](../development/README.md) for branching and review, the [testing guide](../testing/README.md) for test tooling and the [AI guide](../ai/README.md) for agent procedures. Detailed planning must settle pool limits, TLS compatibility, coordination mechanisms, backup cadence, uptime vendor, sampling, telemetry retention, alert thresholds, escalation routes and subscription needs. [Deferred decisions](../product/deferred-decisions.md) DD-022 and DD-024 retain lifecycle and measurement questions, including purge rules, availability exclusions, load profiles and drill design.
