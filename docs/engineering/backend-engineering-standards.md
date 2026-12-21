# Backend Engineering Standards

[Engineering guide](README.md) · Approved target standards

Follow [Backend ownership](../architecture/backend-architecture.md), [ADR-002](../adr/ADR-002-backend-modularity.md) and the [REST contract](../architecture/api-architecture.md). Apply [Membership authorization](../adr/ADR-005-membership.md) and [isolation](../adr/ADR-004-workspace-isolation.md) together.

## BES-001 — Controller Responsibilities

Controllers handle HTTP composition, request validation context, and application operation invocation. Controllers must not contain business logic or direct database queries.

Bind the DTO and verified actor, call one application operation and compose the HTTP response. Keep permission decisions in application policies so other entry points enforce them too.

## BES-002 — Service and Use Case Organization

Use explicit business operations, focused feature services, and dedicated use cases for complex scenarios.

Name operations by intent. A focused service can handle a simple read. Coordinate Status replacement across Workflows and Issues in a use case so both changes succeed together.

## BES-003 — Dependency Injection

Use constructor injection and justified interfaces. Avoid unnecessary DI abstractions and mechanisms that conceal circular dependencies.

Inject the owning module’s public capability. Use a port where it isolates a real boundary. If two services require each other, reconsider ownership or move coordination up before reaching for a lazy reference.

## BES-004 — DTO Validation

Use explicit request DTOs, a global validation policy, strict allowed fields, and separate domain validation.

Use NestJS validation to reject undeclared fields, including nested input. Check syntax and shape at entry. Check current Membership and same-Workspace relationships inside the operation because a valid DTO proves neither.

## BES-005 — Entity Updates

Use explicitly permitted fields and domain operations. Avoid uncontrolled `Partial<Entity>` updates and indiscriminate spreading of request bodies into entities.

Translate allowed fields into an operation-specific input. Keep Workspace identity and audit fields under server control to prevent mass assignment, even when the client uses generated types.

## BES-006 — Response Mapping

Explicitly map permitted response fields. Introduce dedicated mappers for complex or reusable transformations. Do not expose ORM entities directly.

Project nested fields as carefully as top-level fields. A Membership view must not leak private account settings. Inline a simple projection and share a mapper when multiple endpoints need identical disclosure rules.

## BES-007 — Error Architecture

Use stable application and domain error codes with centralized mapping to RFC 9457 Problem Details. Domain policies must remain independent of HTTP.

Have policies return or raise a stable failure independent of NestJS. At the HTTP boundary add a correlation ID and safe field errors. Follow API-006 and resource visibility rules to avoid revealing inaccessible records or database details.

## BES-008 — Transaction Propagation

Use an explicit transaction context and the corresponding transactional EntityManager for all participating operations. Respect the approved transaction-scoped RLS architecture.

The use case owns atomicity. Derive transaction-local PostgreSQL context from verified identity and authorized scope under the restricted Runtime role. Pass the same manager through every module, including reads. Global repositories can escape RLS context. Roll back on failure and leave no pooled session state. See [ARLS-001–010](../architecture/security-architecture.md).

## BES-009 — Persistence Queries

Use TypeORM repositories for straightforward operations. Use QueryBuilder or parameterized SQL for justified complex queries.

Obtain repositories from the participating manager. For complex scoped aggregates bind values and allowlist sort columns because identifiers cannot safely come from arbitrary input. Preserve [data constraints](../architecture/data-architecture.md) on every path.

## BES-010 — Query Efficiency

Bound collections, select necessary fields, control relation loading, avoid N+1 queries, and optimize based on measurements.

Apply authorized filters before counts and pagination. Batch related rows for an Issue page. Compare query counts and plans on representative data before adding joins or indexes that may increase write cost.

## BES-011 — External Side Effects

Explicitly separate database transactions from external side effects. Define failure and retry behavior. Do not assume external effects participate in database transactions.

Send invitation email after commit. A delivery failure leaves durable state, so define safe resend and duplicate handling without repeating the write. Follow [ADR-015](../adr/ADR-015-background-processing.md) for background work.

## BES-012 — Configuration Access

Access configuration through typed and validated configuration providers. Avoid direct `process.env` access in business logic.

Validate required values at startup and inject narrow settings. Fail clearly without printing secrets. Restrict environment reads to configuration boundaries so behavior is reproducible across environments.

## BES-013 — Backend Naming

Use consistent NestJS-oriented naming conventions and meaningful suffixes, considering established repository conventions.

Follow nearby kebab-case files and PascalCase classes such as `auth.controller.ts` and `AuthController`. Use role suffixes like `Service`, `Module` and `Dto` to make ownership searchable. Avoid unrelated renames where legacy conventions vary.

## Illustrative TypeORM fragment

Inside an authorized operation with transaction-local scope already set, assume a validated title and an Issue loaded for that Workspace. Names are illustrative.

```ts
// Avoid — arbitrary assignment and a repository outside the transaction.
await globalRepository.save({ ...issue, ...request.body })

// Prefer — apply the permitted change and retain the transaction.
issue.rename(validatedTitle)
await manager.getRepository(Issue).save(issue)
```
