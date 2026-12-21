# Doshka backend architecture

[Architecture guide](README.md) · [Principles](principles.md) · [System architecture](system-architecture.md) · [Product baseline](../product/README.md)

The target is one NestJS modular monolith in `webApi/`. REST controllers expose application operations. Business modules own decisions and writes in shared PostgreSQL through TypeORM. A Workspace is the tenant boundary even when one request spans several Workspaces. A single database lets operations such as member removal commit all required changes together.

The BA and BMB decisions below are approved. The nine-module map, import graph, folder examples and placement of individual coordinators are a **working design**. Product rules govern outcomes throughout. Examples do not establish new product policy or prescribe a migration sequence.

## Current implementation

[AppModule](../../webApi/src/app.module.ts) registers Auth and Users alongside Database, Email, scheduling and Cleanup. [AuthModule](../../webApi/src/features/auth/auth.module.ts) imports Users and Email, registers session and token entities and exports AuthService. [UsersModule](../../webApi/src/features/users/users.module.ts) registers User and exports UsersService. Both features already have controllers and DTOs.

The other seven business modules and the coordination described below are absent from this registration. Existing service exports do not establish the intended public surface, tenant enforcement or transaction behavior. Evolve incrementally under AP-010. Audit remediation is separate.

## Approved backend decisions

| ID | Decision | Design consequence |
|---|---|---|
| BA-001 | Pragmatic Modular Architecture | Apply Clean Architecture, SOLID and DDD selectively where they improve clarity, correctness or testing. |
| BA-002 | Module organization | Group by business responsibility. Keep technical layers local to the feature. |
| BA-003 | Application services | Use feature services for simple operations and dedicated application use cases for complex workflows. |
| BA-004 | Domain logic | Keep straightforward rules in services. Extract complex invariants into policies or models. |
| BA-005 | Persistence | Use TypeORM repositories directly for simple work. Specialize for query complexity, testability or domain needs. Avoid generic wrappers. |
| BA-006 | Communication | Cross module boundaries through explicitly exported services and contracts. |
| BA-007 | Validation | Separate request DTO checks, business validation and persistent constraints. |
| BA-008 | Transactions | Application operations define atomic work. Persistence implements it and supplies the same transaction context to all participating operations. |
| BA-009 | Entity exposure | Return explicit response DTOs. Keep TypeORM entities internal. |
| BA-010 | Shared code | Share genuinely reusable technical capabilities and cross-cutting concerns. Keep business logic with its owner even when several features need it. |
| BA-011 | Dependencies | Define public interfaces, control import direction and prohibit module cycles. |
| BA-012 | Folder structure | Use consistent names and organize according to actual complexity. Omit unused layers and empty directories. |

## Approved module boundaries

| ID | Boundary |
|---|---|
| BMB-001 | Workspaces contains distinct lifecycle, membership, invitation, ownership and access responsibilities. |
| BMB-002 | Workflows contains separate Issue Workflow and Project Workflow capabilities. |
| BMB-003 | Workspaces owns access policies used by all consumers. Security Architecture defines enforcement requirements. |
| BMB-004 | Dedicated use cases explicitly coordinate complex cross-module operations and their transactions without reciprocal imports. |
| BMB-005 | Personal Space aggregates authorized user-specific reads. All Issue mutations use the original Issues operations. |
| BMB-006 | Specialized cross-domain reads are allowed for complexity or performance while preserving ownership, isolation, authorization and rule semantics. |
| BMB-007 | Add internal components or independent modules only for demonstrated responsibility, complexity or changed requirements. |

## Business modules and public boundaries

Each row describes the proposed owner, the operations available to consumers and where its authority ends. The graph below specifies allowed imports for each row. References use the [functional catalog](../product/functional-requirements.md), [domain model](../product/domain-model.md), [business rules](../product/business-rules.md) and [permissions](../product/roles-and-permissions.md).

| Module | Purpose, owned concepts and public capabilities | Boundary and trace |
|---|---|---|
| Auth | Establish identity. Coordinate signup, verified email, login, recovery, password and email changes. Manage independent sessions, logout and reauthentication evidence. | Users owns durable account state. Workspaces determines grants. Password change retains the current session and ends others. Reset ends all. FR-IAM-001–009, BR-AUTH-001–009. |
| Users | Own account lifecycle, profile, theme, language and timezone. Expose restricted account lookup, updates, soft deletion and restoration operations. | Ownership checks come from Workspaces. Auth handles verification. Context layouts belong to View Preferences. FR-IAM-010, FR-USR-001–004, BR-AUTH-010–011, AUTHZ-008. |
| Workspaces | Manage private Workspace creation, settings, prefix, deletion and restoration. Manage membership, roles, invitations, leaving and ownership transfer. Expose current access decisions and authorized scopes. | Email delivers invitations. Only a matching verified account may accept. Issues owns allocated numbers. Prefix changes preserve numbers. FR-WS-001–007, FR-MEM-001–007, BR-WS-001–012. |
| Projects | Own optional groupings, descriptions, dates, priority, status selection, optional member Lead, archive and deletion states. Expose scoped reads, changes and progress calculation from supplied counts. | No project memberships. Issues owns project references. Archiving leaves Issues accessible. Completed Projects allow Issue work. FR-PRJ-001–010, BR-PRJ-001–007, PRJ-001–012. |
| Issues | Own Issues, sequential Workspace numbers, one optional current Assignee, authorship, dates, priority, hierarchy and Project, status and Label references. Expose reads, search, moves, transitions, lifecycle operations and scoped bulk reference updates. | Resolve valid targets through their owners. Parent completion is manual with an offer to complete outstanding children. Parent archive includes children. FR-ISS-001–017, FR-VW-001–006, 008, 010, BR-ISS-001–004, ISS-009–012. |
| Workflows | Own two Workspace configurations. Initialize, list and manage ordered statuses, category mappings and separate defaults. Validate selections and warn before category changes. | Issues and Projects own record transitions. Permit any authorized transition. No per-Project workflow. FR-CFG-001–007, DOM-CFG-001–008, BR-CFG-001–006, 009–010. |
| Labels | Own the Workspace Label catalog, name uniqueness, lookup and management. | Issues owns multiple Label associations per Issue. No required initial Labels. FR-CFG-008, FR-ISS-008, DOM-CFG-010, BR-CFG-007–009. |
| Personal Space | Compose private dashboard, My Issues, Today, Upcoming, archived views, filters and personal search across current memberships. Expose bounded queries. | No independent Issue copies or write rules. Users supplies timezone. FR-PS-001–007, FR-VW-009–010, BR-PS-001–008. |
| View Preferences | Read and save the actor's layout, filters, grouping, sorting and visible properties independently per view context. | Preferences confer no data access. Users owns global settings. Named Saved Views are outside MVP. FR-VW-001–007, VW-005–006, BR-PS-009. |

## Dependency model

An arrow means the consumer on the left may import the provider's NestJS module for an exported capability. These are proposed direct business imports. Technical wiring is omitted. The composition node represents selected providers registered at the application root for illustration, without adding a business module or a global orchestration service.

```mermaid
flowchart TD
    Root["Application composition"] --> Auth
    Root --> Users
    Root --> Workspaces
    Root --> Projects
    Root --> Issues
    Root --> Workflows
    Root --> Labels
    Root --> Personal["Personal Space"]
    Root --> Preferences["View Preferences"]
    Personal --> Users
    Personal --> Workspaces
    Personal --> Issues
    Preferences --> Workspaces
    Issues --> Projects
    Issues --> Labels
    Issues --> Workflows
    Issues --> Workspaces
    Projects --> Workflows
    Projects --> Workspaces
    Labels --> Workspaces
    Workflows --> Workspaces
    Workspaces --> Users
    Auth --> Users
```

- **Public contract** describes what the owner offers, such as scoped Issue counts. A type reference alone creates no NestJS provider registration. Do not reach into another module's repositories, entities or private providers.
- **NestJS import** makes exported providers available for injection. Imports are direct where needed. Importing Issues does not automatically expose Projects. Users has no business imports. Preferences consults Workspaces only for Workspace contexts.
- **Runtime calls** follow an operation's steps. For example, a progress query can call Issues and then pass counts to Projects. Projects never needs to import Issues. Similarly, a transfer use case supplies Auth evidence to Workspaces. Returning data creates no reverse dependency.

A consumer-first ordering is application composition, Personal Space, View Preferences, Issues, Projects, Labels, Workflows, Workspaces, Auth, Users. Every arrow advances in that order. Keep infrastructure free of reverse business imports by wiring scheduled handlers and technical providers at composition time. Recheck the graph when changing exports or registration. Neither an event bus nor a general orchestration framework is required.

## Internal organization

Illustrative paths for a simple catalog and a larger feature follow. Only representative files are shown.

```text
features/labels/
  labels.module.ts
  labels.controller.ts
  labels.service.ts
  dto/create-label.dto.ts
  dto/label-response.dto.ts
  entity/label.entity.ts

features/workspaces/
  workspaces.module.ts
  workspaces.controller.ts
  dto/invite-member.dto.ts
  dto/membership-response.dto.ts
  lifecycle/workspace.service.ts
  memberships/memberships.service.ts
  invitations/accept-invitation.use-case.ts
  ownership/ownership.service.ts
  access/workspace-access.policy.ts
  persistence/membership.entity.ts
  persistence/membership.repository.ts
  mappers/membership.mapper.ts
  public/workspace-access.ts
```

Controllers adapt HTTP inputs and authenticated context to application calls and translate outcomes. Request DTOs describe acceptable input. Response DTOs define visible fields. Map simple results inline and extract a mapper when several responses share conversions or sensitive projections. Keep serialization out of domain decisions.

Feature services implement cohesive operations such as renaming a Label. A dedicated use case sequences dependent checks, writes and effects when a service method would obscure a workflow. Policies express decisions such as which roles an Admin may manage. Models can protect related state changes such as one-level parentage. Keep these rules independent of HTTP and persistence plumbing.

Entities represent stored state. Repositories load and persist it. A specialized membership repository might encapsulate a concurrency-sensitive ownership update. Wrapping every TypeORM method adds no such benefit. Export a focused service directly when sufficient. Introduce a separate public contract when consumers need a narrower or more stable boundary. A directory alone enforces no visibility.

## Request, access and persistence rules

1. **Validate input.** Request DTOs check shape, types, required choices and formats. Derive the actor from trusted identity. Reject unsupported input without exposing storage errors or secrets.
2. **Authorize the operation.** Require verified product access. Workspaces applies current membership, role, actor-target restrictions and Workspace lifecycle. Each owner applies resource state and relationship rules. Check the actual resource and every referenced target in the same Workspace. Enforce scope before search, counting, grouping or pagination. Recheck delayed actions and writes against current grants. Role changes apply immediately. Project Lead grants no authority. A Viewer retains personal settings access.
3. **Validate business state.** For example, Issues checks Start Date ≤ Due Date, current Assignee membership and matching parent Project, including no Project. Reject edits to archived records until unarchived. Ordinary reads exclude soft-deleted data. Restoration uses separate permissions and the 30-day window for Workspaces, Projects and Issues (INV-009). Workspace deletion requires Owner reauthentication and explicit confirmation.
4. **Protect durable state.** Use appropriate PostgreSQL uniqueness and referential constraints alongside service checks, for example for active memberships and Workspace-scoped references. A successful precheck alone cannot prevent races. Plan reviewable migrations and recovery before changing persistence.
5. **Map the result.** Select authorized fields explicitly, including nested results. For example, a membership response can display public profile details without returning account credentials or session data. Translate conflicts into predictable application outcomes. Use API-005–007 for DTOs and Problem Details. Feature payloads remain open.

The application operation chooses which checks and changes must succeed together. Database infrastructure implements begin, commit and rollback. Within a TypeORM transaction all participating reads and writes, including those behind exported services, use repositories bound to its transaction manager. Do not fall back to a default repository or independently commit a nested step. Roll back the entire change on failure. Protect mutable preconditions through commit against concurrent actions. From first workspace-scoped persistence, combine application authorization with PostgreSQL RLS. Set verified context locally to each transaction and use its manager throughout. Runtime must neither own protected tables nor bypass RLS. Keep Migration separate ([SECARCH-009, ARLS-001–004](security-architecture.md)). Isolation level, locking and retry details remain open.

A bounded read may use one specialized query when service composition would cause excessive round trips or inconsistent totals. Agree projections and semantics with data owners, apply the same access predicates and avoid private entity imports. Keep mutations behind owner operations. A lost response leaves the write outcome uncertain. Check durable state before repeating a consequential action.

## Representative interactions

The examples place the dedicated coordinators at application composition except for GetPersonalIssues, which fits within Personal Space. Each entry point calls its provider directly. Participating modules never call back into it. Each atomic step below includes the relevant current-state authorization checks. No external delivery is required for these nine examples. If a later decision adds delivery, keep it outside the atomic database change and handle failure separately.

### 1. Create Workspace — FR-WS-001, FR-CFG-001

**CreateWorkspace** checks the verified creator through Auth and Users. In one transaction Workspaces creates the Workspace and a single Owner membership for that actor. Workflows initializes both configurations against the new Workspace and Owner. Each required category has at least one status and each workflow has a valid default. Issues initializes the dedicated IssueCounter in the same transaction. Expose nothing partially initialized. No Label is required. An invitee can instead join directly. Prefix rules and initial status choices remain open (DD-007, DD-016).

### 2. Remove Workspace Member — FR-MEM-006

**RemoveWorkspaceMember** asks Workspaces to authorize the Owner or an Admin acting only on a Member or Viewer. Protect the Owner and distinguish voluntary leaving (WS-005). Atomically end membership, clear the target's assignments on all Workspace Issues through Issues and clear their Lead references through Projects. Preserve authored work, historical attribution and other Workspaces. Prevent racing assignments from surviving removal. Cleanup is part of removal even if the affected records are hidden from ordinary views. Access ends immediately and rejoining requires a new invitation. Restoration edge cases and concurrency techniques remain open (DD-008, DD-022).

### 3. Delete Project — FR-PRJ-009

**DeleteProject** checks Owner or Admin access through Workspaces and requires an explicit PRJ-009 choice. Projects verifies the target. Issues checks applicable move or delete rights and handles the full scoped hierarchy. In one transaction either detach all associated Issues while retaining matching parent-child relationships or soft-delete the associated Issues, then soft-delete the Project. Reject missing choices or conflicting attachments. Project archive has no such cascade. Resolve interactions with standalone child choices (ISS-012), archived records and restoration before implementing ambiguous cases (DD-012–014, DD-022).

### 4. Transfer Workspace Ownership — FR-WS-005

**TransferWorkspaceOwnership** requires Auth evidence of current Owner reauthentication and acceptance by the intended other member. Workspaces retains the original Owner while waiting. Never hold a transaction open for human input. At acceptance revalidate both identities, current ownership, active membership and Workspace state. Atomically promote the recipient and demote the previous Owner to Admin. Preserve exactly one Owner and one role per membership. Ordinary role changes cannot perform this transfer. Offers expire after 24 hours (ARLS-009). Additional eligibility details and competing requests remain open (DD-002, DD-006).

### 5. Delete User Account — FR-IAM-010

**DeleteUserAccount** verifies the authenticated actor's authority over their own account through Auth. Workspaces checks every active ownership, independent of the selected Workspace. Block deletion until each is transferred or the Workspace deleted. Couple this check and Users' soft deletion atomically against concurrent creation, transfer or restoration. Do not automatically delete shared work. Apply ISL-011–014. Revoke all sessions, end memberships, clear assignments and leads and preserve authorship. Protected recovery within 30 days requires subsequent login and fresh invitations. Recovery proof and unavailable Owner handling remain open (DD-003, DD-008).

### 6. Replace an in-use status — FR-CFG-007

**ReplaceWorkflowStatus** checks the relevant Owner or Admin configuration grant through Workspaces. Workflows requires a distinct replacement in the same Workspace and workflow. Reject removal of the last status in a required category. In one transaction Issues or Projects migrates affected references, Workflows ensures a valid default and removes the old status. Prevent new references to the retiring status. Evaluate progress and personal views using the resulting categories. Resolve cross-category choices, warnings and archived or deleted references before allowing affected replacements (DD-017). Never leave dangling references.

### 7. Delete Label — FR-CFG-008

**DeleteLabel** checks the Workspace Label management grant (Owner, Admin or Member). Labels verifies the scoped target. Issues detaches it from every associated Issue and Labels removes it in the same transaction. Prevent concurrent attachment and preserve Issues and other Labels. Resolve lifecycle handling for historical records and possible Label restoration under DD-017 before selecting the persistence strategy.

### 8. Retrieve Personal Space Issues — FR-PS-001–007, FR-VW-009–010

**GetPersonalIssues** in Personal Space intersects optional Workspace filters with current Workspaces access. Users supplies personal timezone. Issues returns a bounded authorized projection with workflow categories. Use consistent access and Issue state for rows and totals, including an empty result for zero memberships. No write transaction is needed.

- My Issues separates Assigned to me from Created by me. Include undated and terminal Issues where applicable. Hide archived Issues by default and support a separate archived view.
- Today and Upcoming require assignment to the actor and exclude Completed and Canceled. Today matches Start Date today or Due Date today or overdue. Upcoming matches a future Start Date or Due Date. Use local calendar days.
- Apply OR within a filter and AND across filters. Global boards group statuses by system category. A move selects a concrete status in the original Workspace and invokes the Issues transition operation with fresh authorization. Workspace boards use concrete statuses directly.

Use calendar dates in the personal timezone (DA-008). Overlap, cursor details, board conflicts and search details remain open (DD-018–021).

### 9. Calculate Project Progress — FR-PRJ-007

**CalculateProjectProgress** checks Workspace access to the Project and Issues, including Viewer reads. Projects resolves the scoped Project. Issues supplies counts using Workflows category semantics from one consistent read. Count eligible leaf Issues including archived ones, excluding Canceled and soft-deleted records. Projects computes **100 × Completed eligible leaves / eligible leaves**, returning **0%** for an empty denominator. Two Completed leaves and one Started leaf plus a Canceled leaf yield two thirds. No write or automatic Project transition occurs even at 100%. Defer rounding, deleted-child leaf classification and canceled-parent edge cases (DD-010–011).

## Infrastructure and shared code

| Capability | Technical responsibility |
|---|---|
| Database | PostgreSQL connectivity, TypeORM configuration, transaction execution and migration support. Business owners define atomic outcomes. |
| Configuration | Validate environment settings and separate local, test and production secrets, data and effects. |
| Email | Encapsulate Resend delivery and provider errors. Auth and Workspaces decide when to send. A committed invitation proves neither delivery nor membership. |
| Background Processing | Initially run within the backend. Preserve tenant context and authorization. Assess duplicates, missed work, restarts and recovery before delaying work. Keep required invariants synchronous. |
| Logging and Observability | Correlate structured outcomes and errors across requests and jobs. Support health checks and external uptime monitoring. Exclude passwords, tokens and unnecessary personal data. |

Common code can provide reusable DTO validators and safe error translation. Keep Workspace access, progress, numbering and status semantics with their owners. Repeated imports alone do not justify shared business helpers.

## Verification strategy

- **Unit** — Exercise the role and target matrix, ownership transitions, required categories, hierarchy, date boundaries and progress denominators. Check that a Viewer can save personal preferences yet cannot edit Issues.
- **Integration** — Use isolated PostgreSQL data. Fail each multi-module write after an intermediate update and verify full rollback. Race removal against assignment, transfer against account deletion, replacement against status selection and concurrent Workspace number allocation. Verify scoped constraints and read equivalence across specialized and ordinary queries.
- **End to end** — Exercise verified onboarding, invitation acceptance, independent sessions, both Project deletion choices and revoked access from a global board. Attempt foreign references and inspect search totals and response DTOs for leaks. Simulate provider failure without real delivery.
- **Architecture and operations** — Review imports and exports for cycles and private access. Measure bounded reads, writes and search against NFR-PERF-002–003 with representative data. Test recovery separately. Workload and drill definitions remain open (DD-024).

## Traceability and open design questions

| Decision group | Governing direction | Verification focus |
|---|---|---|
| BA-001–004, BA-010–012, BMB-001–002, BMB-007 | AP-001–004, AP-009–010, SA-002 | Ownership, import direction and incremental evolution (NFR-MNT-001–004) |
| BA-005–006, BA-008, BMB-004 | AP-007–008, SA-003, SA-005–006 | Atomicity, conflicts, data protection and external failures (NFR-REL-001–004, NFR-DAT-001–006) |
| BA-007, BA-009, BMB-003, BMB-005–006 | AP-006, AP-008, SA-003–004, SA-007–009 | Authorized projections, privacy, bounded reads and diagnostics (NFR-SEC-001–012, NFR-OBS-001–005) |

Consult the [quality objectives](../product/non-functional-requirements.md), [MVP scope](../product/scope.md) and [deferred decisions](../product/deferred-decisions.md) before implementation. In addition to the workflow questions above, confirm the following.

- Should individual coordinating providers stay at application composition or move into feature-specific registration as responsibilities grow? Preserve one-way imports either way.
- Which module should host combined Workspace search and optimized cross-domain projections? The examples assume Issues supplies Issue projections and Projects owns the progress formula. Physical query placement and projection contracts remain open.
- Where should credential-related writes divide between Auth and Users? How should Workspace-specific preference contexts behave after membership loss? The working split preserves account ownership and denies stale access.
- Follow [Security](security-architecture.md) for identity and authorization, [Data](data-architecture.md) for atomic per-Workspace IssueCounter allocation and [API](api-architecture.md) for error and retrieval conventions. Replay classification, imports and detailed contracts remain open (DD-001–004, DD-015).
