# Backend work

Apply [root instructions](../AGENTS.md) first. These are approved targets. Inspect the actual modules, migrations and tests before claiming compliance, especially RLS enforcement.

## NestJS and contracts

- Follow the [modular monolith](../docs/adr/ADR-001-modular-monolith.md) and [Backend boundaries](../docs/architecture/backend-architecture.md). Use explicit module exports and public contracts. Keep private providers, entities and repositories inside their owning module.
- Keep controllers focused on HTTP transport. Validate DTOs at the boundary, map permitted fields explicitly and map responses without leaking persistence entities (BES-006).
- Let application use cases coordinate services, authorization and atomicity. Keep business invariants in domain policies independent of HTTP. Use focused services for cohesive operations.
- Check the [API architecture](../docs/architecture/api-architecture.md) and [REST contract](../docs/adr/ADR-012-rest-contract.md). Preserve stable errors, centralized Problem Details mapping and consumer compatibility. Verify actual schemas before assuming endpoint details.

## Authorization and persistence

- Check [permissions](../docs/product/roles-and-permissions.md), actor, target, lifecycle and current membership. Authentication and guards precede resource policy checks. PostgreSQL RLS isolates rows while application policies enforce permissions.
- Follow [security architecture](../docs/architecture/security-architecture.md) ARLS rules and [Workspace isolation](../docs/adr/ADR-004-workspace-isolation.md). Derive transaction-local context from verified identity and authorized scope using the restricted Runtime role.
- Under BES-008 propagate the same TypeORM transactional EntityManager across all participants including reads. Avoid global repositories inside the transaction. Roll back on failure, leave no pooled state and keep external effects outside database atomicity.
- Follow [data architecture](../docs/architecture/data-architecture.md) for constraints, lifecycle and migrations. Confirm the database target and separate authorization before schema or migration work. Plan isolated empty and upgrade rehearsals and recovery.

## Verification

Use [Backend standards](../docs/engineering/backend-engineering-standards.md), [Backend testing](../docs/testing/backend-testing.md) and [Test infrastructure](../docs/testing/test-infrastructure-and-ci.md). Cover policies, DTOs, responses, denial, cross-tenant access, revoked membership, transaction rollback and pooled context leakage as applicable. Verify disposable Test isolation before HTTP or database integration runs. Starter specs alone cannot establish these guarantees.
