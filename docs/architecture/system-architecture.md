# Doshka system architecture

[Architecture guide](README.md) · [Architecture Principles](principles.md) · [Product baseline](../product/README.md)

## Overview and status

**Approved target.** Individuals and small teams use a browser application to manage work in private Workspaces. A single backend enforces access and coordinates changes across related records in PostgreSQL. Personal Space gives a user one view across Workspaces without merging their permissions. The diagrams and SA decisions below describe the [MVP](../product/scope.md).

**Implemented in the repository.** The [npm workspaces](../../package.json) contain a [React entry point](../../webClient/src/main.tsx) with a [TypeScript and Vite build](../../webClient/package.json) and a [NestJS entry point](../../webApi/src/main.ts) with [TypeORM](../../webApi/src/infrastructure/database/database.module.ts) and [Resend integration](../../webApi/src/infrastructure/email/email.service.ts). [Docker Compose](../../infrastructure/docker-compose.yml) defines local services including PostgreSQL. These observations establish the starting stack only.

**Unverified.** The [Vercel rewrite](../../webClient/vercel.json) and service code do not establish what is deployed. No production systems were queried. Live configuration, isolation controls, delivery behavior, monitoring coverage, capacity and recovery remain unverified.

## System context

The C4 context view treats Doshka as one software system. A person can hold different roles in different Workspaces. The email provider delivers messages outside Doshka's trust boundary.

```mermaid
flowchart LR
    person["Person — User or invitee"]
    system["Software system — Doshka<br/>Manages accounts, shared work and personal views"]
    mail["External software system — Transactional email service"]
    person -->|Uses the web application| system
    system -->|Requests account and invitation emails| mail
    mail -->|Delivers email| person
```

## Containers and responsibilities

The C4 container view expands Doshka into applications and a data store. The boundary groups responsibilities across hosting providers. The SPA executes in the user's browser, outside the trusted backend.

```mermaid
flowchart LR
    person["Person — User or invitee"]
    subgraph doshka["Doshka — Software system"]
        spa["Container — Browser SPA<br/>React, TypeScript, Vite<br/>Presents work and collects input"]
        api["Container — Backend<br/>NestJS modular monolith<br/>Enforces rules and runs background work"]
        db[("Data store — PostgreSQL<br/>Shared schema for Workspace data")]
        spa -->|REST over HTTPS| api
        api -->|Reads and writes via TypeORM| db
    end
    mail["External software system — Transactional email service"]
    person -->|Interacts with| spa
    api -->|Requests account and invitation emails| mail
    mail -->|Delivers email| person
```

### SA-001 — Frontend deployment

Deploy the React single-page application independently, using TypeScript and Vite. Keep both applications in the npm monorepo and coordinate compatible releases through documented public contracts. Apply Feature-Sliced Design with downward layer dependencies, independent peer slices and public interfaces.

The SPA presents responsive, accessible, online-first views and personal preferences. For example, status grouping uses concrete statuses in a Workspace and stable system categories on a global Personal Space board (VW-009). Visible controls communicate available actions. Only the backend can grant access.

### SA-002 — Backend deployment

Deploy one NestJS modular monolith as the primary backend. At the system level, its responsibilities are to validate requests, enforce identity and access rules, coordinate business operations, persist changes and initiate external effects. Organize business capabilities behind explicit internal interfaces without cycles or dependencies on private internals.

For example, removing a member ends access and clears their Issue assignments and Project leadership in that Workspace while preserving their work and authorship (BR-WS-004–006). The backend must coordinate the whole outcome even under concurrent changes. Workspaces owns access policy (BMB-003).

### SA-003 — Shared persistence and tenant isolation

Use one shared PostgreSQL database and shared schema for multiple Workspaces within an environment. PostgreSQL stores persistent state through TypeORM. Combine application validation with persistent constraints and atomic changes where required.

- **Access.** Workspace is the tenant boundary. From first workspace-scoped persistence, combine application authorization with PostgreSQL RLS. Set verified context locally to each transaction and use its manager throughout. Runtime must neither own protected tables nor bypass RLS. Keep Migration separate ([SECARCH-009, ARLS-001–004](security-architecture.md)). For every operation, apply the [permission matrix](../product/roles-and-permissions.md) with current membership, role, actor, target and lifecycle restrictions in each affected Workspace. Client identifiers confer no authority. Role changes take effect immediately. Invitation, deletion and restoration use their limited authorization paths (INV-WS-009).
- **Integrity.** Each Issue belongs to exactly one Workspace, even without a Project. Projects, parent Issues, statuses and labels must belong to the same Workspace as the referencing Issue. Parent and child share a Project or both have none. Ownership transfer must preserve exactly one Owner per active Workspace even under contention (INV-WS-001, INV-ISS-001–012).
- **Personal Space.** Aggregate only the user's own currently authorized Issues, including in search. Keep assigned and created views distinct. Today and Upcoming use assignments and the user's timezone. Loss of access removes affected results. Personal Space works with zero Workspaces, creates no duplicate Issues and grants no extra rights. Personal view preferences remain private to their owner (INV-PS-001–006, BR-PS-001–009, BR-WS-012).

### SA-004 — Communication and data flow

The SPA calls the backend REST API directly over HTTPS. MVP requires no separate BFF or API gateway. The browser has no direct database or email-provider access.

1. The SPA requests a bounded view or submits a change. The backend validates untrusted input, applies authentication and authorization appropriate to the operation and protects sensitive flows against abuse.
2. For reads, the backend limits results to the authorized context before returning data. Ordinary views and search exclude soft-deleted records.
3. For writes, the backend checks the original records and related entities. For example, a global board move must resolve to a status in the Issue's own Workspace workflow and update the original Issue under current permissions (BR-PS-007).
4. The backend returns a documented outcome without exposing secrets. The SPA distinguishes loading, empty results, denied access, failed operations and lost connectivity. A lost response alone cannot establish whether a write succeeded.

### SA-005 — Background processing

Run background work within the backend initially. Preserve tenant scope and the operation's authorization and integrity requirements across delayed execution. Required invariants such as a single active Owner cannot depend on eventual best-effort cleanup.

Before deferring work, assess the consequences of loss, delay, duplicate execution, restarts and partial failure. For example, if an invitation is recorded but email delivery fails, the stored invitation alone cannot establish delivery. Where loss is unacceptable, define how to detect and recover missed work and handle repeats safely before relying on asynchronous execution. Apply INFRA-015 for scheduling, bounded retries and restart recovery. Specific coordination and delivery mechanisms remain open. Introduce separate workers or queues only for demonstrated reliability, workload or operational needs.

### SA-006 — External integrations

Business logic decides when verification, recovery or invitation email is warranted. The backend uses defined infrastructure interfaces for external services. Keep provider credentials, SDK calls, request formats and provider error translation behind those interfaces. Email delivery never grants membership. Acceptance requires the invited verified email (BR-WS-002). Transactional email supports core flows and adds no user-facing integration or automation scope.

## Environments and deployment

### SA-007 — Environment boundaries

Separate configuration, credentials, data and side effects across environments. Keep secrets out of source control and browser artifacts.

| Environment | Boundary |
|---|---|
| Local | Use Docker Compose for development with local data, dedicated credentials and controlled external effects. |
| Test | Use isolated data and credentials. Tests must run without production data, production credentials or real external side effects, including email delivery. |
| Production | Use dedicated live resources and restricted access. Protect traffic with HTTPS for web communication, safeguard production data and verify backups through restoration exercises. |

A separately hosted staging environment is outside the MVP commitment. [INFRA-001–011](infrastructure-architecture.md) require local mail capture by default, disposable Test services per run, validated configuration, isolated secrets and human-approved releases.

### SA-008 — Intended production topology

| Provider | Approved responsibility | Communication |
|---|---|---|
| Vercel | Host the frontend build | Serves SPA assets to the browser over HTTPS |
| Render | Host the NestJS backend including initial background tasks | Receives REST calls directly from the browser over HTTPS |
| Neon | Host shared PostgreSQL | Backend reads and writes via TypeORM |
| Resend | Deliver transactional email | Backend requests delivery through its infrastructure interface |

Vercel serves the application assets. The running SPA initiates API requests directly to Render. Provider assignments express deployment direction only. Domains, regions, service plans, instance counts, network settings and backup configuration have not been independently verified.

### SA-009 — Observability

Use consistent structured logs for operations, outcomes and failures. Correlation IDs connect related requests and events, including background processing. Track frontend and backend errors while excluding passwords, tokens and unnecessary personal or sensitive content from diagnostics. Health checks report service health. Uptime monitoring measures availability from outside the service.

Evaluate observations against the [quality objectives](../product/non-functional-requirements.md), including 99.5% monthly availability. Verify recovery separately against RPO ≤ 24 hours and RTO ≤ 4 hours. Use Sentry and independent SPA and API uptime checks. Verify managed backups and supplement according to gaps (INFRA-012–014). Uptime vendor, measurement boundaries, exclusions, alert thresholds and recovery drills remain open (DD-024).

## Constraints, assumptions and deferred decisions

- Plan for 1,000 registered users, up to 50 members and 10,000 Issues per Workspace. Treat 100 Projects per Workspace and 50 concurrent users as provisional workload assumptions. These figures establish neither hard limits nor measured capacity.
- Evolve incrementally. Protect existing data with reviewable migrations and recovery plans. Prioritize risk-based checks of access revocation, cross-tenant references, concurrent writes and partial failures. Handle audit remediation separately. Stack replacements and microservice decomposition require justification and explicit approval.
- Follow approved Backend and Frontend boundaries, [API conventions](api-architecture.md), [identity policies](security-architecture.md) and [atomic Issue allocation](data-architecture.md). Detailed layouts, feature contracts, physical schema and locking remain open.
- ISL-011 independently approves 30 days for account recovery. Purge, Board interactions, search semantics and cursor details remain open (DD-003, DD-019–022).

## Decision traceability

Read the [principles](principles.md) alongside the [functional requirements](../product/functional-requirements.md), [domain model](../product/domain-model.md), [business rules](../product/business-rules.md), [permissions](../product/roles-and-permissions.md) and [non-functional requirements](../product/non-functional-requirements.md). The references identify constraints and examples. Provider choices come from SA-008.

| Decision | Principles | Relevant product references |
|---|---|---|
| SA-001 | AP-002, AP-003, AP-005 | FR-USR-001–004, FR-VW-001–007, VW-009, NFR-UX-001–002, NFR-ACC-001 |
| SA-002 | AP-001, AP-002, AP-004 | FR-MEM-006, BR-WS-004–006, NFR-MNT-001–004 |
| SA-003 | AP-007, AP-008 | FR-WS-005, FR-ISS-010–012, FR-PS-001–007, AUTHZ-009–010, NFR-SEC-001–002, NFR-DAT-001–003 |
| SA-004 | AP-006, AP-008 | FR-VW-008–010, NFR-PERF-002–003, NFR-SEC-004–008, NFR-REL-001–004 |
| SA-005 | AP-001, AP-009, AP-010 | FR-MEM-002, NFR-REL-002–004, NFR-SCL-001–002 |
| SA-006 | AP-004, AP-009 | FR-IAM-002, FR-IAM-004, FR-MEM-002–003, NFR-SEC-009 |
| SA-007 | AP-003, AP-009 | NFR-SEC-011, NFR-DAT-006, NFR-TST-001–002 |
| SA-008 | AP-003, AP-007, AP-010 | NFR-AVL-001, NFR-REC-001–002, NFR-DAT-004–005 |
| SA-009 | AP-009, AP-010 | NFR-OBS-001–005, NFR-SEC-010, DD-024 |
