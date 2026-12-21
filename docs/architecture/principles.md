# Architecture Principles

[Architecture guide](README.md) · [Approved product baseline](../product/README.md)

These principles describe the target architecture. Product examples illustrate the constraints a design must satisfy. Detailed designs and evidence of implementation remain separate.

## AP-001 — Modular Monolith

**Statement** — Keep one NestJS backend application with clear internal module boundaries.

**Rationale** — Operations such as membership removal affect several capabilities. A single application simplifies coordination and failure handling at the initial product scale.

**Architectural implications** — Keep interactions between modules explicit so a change can be understood and tested without tracing unrelated internals.

**Constraints** — Introducing microservices requires both a demonstrated need and an explicit architectural decision.

**Reconsider when** — Measured scaling limits, failure isolation needs or independent release requirements cannot reasonably be addressed within one application.

## AP-002 — Monorepo

**Statement** — Maintain frontend, backend, infrastructure and documentation together in the existing npm workspaces monorepo.

**Rationale** — A change to a user flow can affect both applications, their environment and the documented behavior. Keeping them together makes those effects reviewable.

**Architectural implications** — Review related changes together while keeping dependencies between workspaces visible. The current npm workspaces are `webClient` and `webApi`.

**Constraints** — Preserve the repository boundary and npm workspaces. Sharing a repository does not permit either application to depend on the other's private implementation.

**Reconsider when** — Demonstrated access restrictions, repository scale or release coordination problems persist after practical improvements within the monorepo.

## AP-003 — Existing Technology Stack

**Statement** — Preserve the [existing stack](../../README.md), including React, Vite, TypeScript, NestJS, TypeORM, PostgreSQL and Docker Compose.

**Rationale** — Continuity keeps existing functionality useful and limits the cost and risk of migrating tools, code and data together.

**Architectural implications** — Evaluate requirements against existing capabilities first. Maintain dependencies and address security upgrade needs under NFR-SEC-012.

**Constraints** — Technology replacements require justification and explicit approval. Explain the limitation, alternatives, migration impact and risks before replacing a technology.

**Reconsider when** — A component loses support, a security issue lacks a viable fix within the stack, or evidence shows the stack cannot meet an approved requirement.

## AP-004 — Domain-oriented Backend Modules

**Statement** — Organize backend modules around business capabilities with clear responsibilities and controlled dependencies.

**Rationale** — Business rules can cross entity boundaries. Removing a member clears assignments and project leadership while preserving authorship (BR-WS-004–006).

**Architectural implications** — Identify who owns each rule and how participating capabilities coordinate. Keep that coordination understandable and testable.

**Constraints** — Avoid cyclic dependencies and access to another module's internals. The conceptual domain model does not dictate module layout. Strict DDD, Clean Architecture and CQRS remain undecided.

**Reconsider when** — Repeated changes scatter one rule across modules, produce conflicting behavior or reveal dependencies that prevent independent testing.

## AP-005 — Feature-Sliced Design

**Statement** — Use Feature-Sliced Design for the frontend, respecting layer direction, slice isolation and public interfaces.

**Rationale** — Workspace and Personal Space boards share interactions but group statuses differently (VW-009). Clear boundaries help preserve those differences as views evolve.

**Architectural implications** — Compose views through public interfaces. Keep context-specific behavior in the slice responsible for it and expose only what consumers need.

**Constraints** — Cross-layer imports point from higher to lower layers. Keep peer slices independent and avoid deep imports into other slices. Exact slice boundaries and directory layout remain open.

**Reconsider when** — Recurring dependency conflicts or duplicated behavior persist after revisiting slice responsibilities and public interfaces.

## AP-006 — REST API

**Statement** — Use REST-style HTTP communication between frontend and backend with consistent, documented contracts.

**Rationale** — Predictable outcomes let the frontend distinguish empty results, authorization failures and failed operations (NFR-UX-002, NFR-REL-001).

**Architectural implications** — Document request expectations, successful results and failure behavior as features are designed. Consider existing consumers when changing contracts.

**Constraints** — Validate untrusted input, protect production traffic with HTTPS and bound large results. Follow [API-001–014 and ARE-001–008](api-architecture.md) for versioning, DTOs, errors, cursor pagination and OpenAPI generation. Feature contracts remain open.

**Reconsider when** — An approved interaction or measured performance requirement cannot reasonably be met through REST-style HTTP after evaluating contract and query improvements.

## AP-007 — Relational Persistence

**Statement** — Use PostgreSQL as the primary persistent store and retain TypeORM.

**Rationale** — Relationships and invariants must survive concurrent writes and partial failures. For example, an active Workspace must always have exactly one Owner (INV-WS-001).

**Architectural implications** — Combine application validation with appropriate database constraints. Choose transaction boundaries around changes that must succeed or fail together, such as ownership transfer. Plan safe, reviewable migrations.

**Constraints** — Protect existing data and referential integrity through upgrades and recovery. Verify restoration against recovery objectives. Use an atomic per-Workspace IssueCounter with unique, non-reusable numbers and permitted gaps (DA-005–006, RDM-006). Physical schema and locking remain open (NFR-DAT-001–006, DD-015).

**Reconsider when** — Verified integrity, workload or recovery needs exceed what PostgreSQL and TypeORM can reasonably support after design and query improvements. AP-003 still applies.

## AP-008 — Workspace Isolation

**Statement** — Treat Workspace as the primary tenant and authorization boundary. The backend enforces access for every operation, including cross-workspace Personal Space queries.

**Rationale** — A user can hold different roles in different Workspaces. Personal Space grants no additional rights (INV-PS-003).

**Architectural implications** — Check current membership, role, actor, target and lifecycle restrictions for each affected Workspace. Limit personal results and search to the user's own authorized work. Edits affect the original Issue under its Workspace permissions. Role changes take effect immediately and lost access removes affected results.

**Constraints** — Never rely on UI visibility or client-supplied identifiers for authorization. Every Issue belongs to one Workspace even without a Project. Keep workspace-owned references within that Workspace. Respect the limited authorization paths for invitations, deletion and restoration (INV-WS-009). Personal preferences remain private to their owner. From first workspace-scoped persistence, combine application authorization with PostgreSQL RLS. Set verified context locally to each transaction and use its manager throughout. Runtime must neither own protected tables nor bypass RLS. Keep Migration separate ([SECARCH-009, ARLS-001–004](security-architecture.md)).

**Reconsider when** — An approved product change alters tenancy or sharing rules. Any revision must explicitly address isolation, revocation and access to existing data.

## AP-009 — Pragmatic Architecture

**Statement** — Prefer the simplest maintainable, testable solution that meets approved requirements.

**Rationale** — Doshka serves individuals and small teams and supports engineering learning. Unnecessary complexity makes product behavior harder to understand and verify.

**Architectural implications** — Use representative workloads to guide optimization and risk-based tests to check critical behavior. Treat capacity targets as planning inputs (NFR-SCL-001–002).

**Constraints** — Avoid speculative abstractions, premature optimization and distributed infrastructure without demonstrated need. Simplicity cannot excuse gaps in security, integrity, accessibility or other quality requirements.

**Reconsider when** — Measured bottlenecks, repeated defects or sustained maintenance costs show that a more involved solution would reduce overall risk or effort.

## AP-010 — Incremental Evolution

**Statement** — Improve the existing application incrementally. Preserve useful functionality, protect existing data and prioritize verified critical security risks.

**Rationale** — Smaller changes make regressions easier to detect and limit the amount of behavior and data exposed to a single failure.

**Architectural implications** — Identify affected flows and data before each change. Verify continuity and intended behavior with risk-based checks. Address verified critical risks ahead of discretionary restructuring through the separate remediation process.

**Constraints** — Avoid a complete rewrite. Preserve useful behavior only where compatible with approved requirements. Plan safe recovery for changes that put existing data at risk.

**Reconsider when** — Evidence shows incremental changes cannot safely address a critical risk or preserve required behavior and data. Compare the impact and recovery options of broader changes before revising the approach.
