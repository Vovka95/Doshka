# Doshka architecture

The [Architecture Principles](principles.md) (AP-001 through AP-010) define the approved direction for architectural decisions, implementation, refactoring and AI-assisted development. They make no claim about current compliance, measured performance or audit remediation.

[System Architecture](system-architecture.md) maps SA-001 through SA-009 to the principles and product requirements. It shows the target system boundaries, data flows and deployment topology alongside repository evidence.

[Backend Architecture](backend-architecture.md) records BA-001 through BA-012 and BMB-001 through BMB-007. It distinguishes approved boundaries from the working module map, proposed imports and example use cases.

[Frontend Architecture](frontend-architecture.md) records FA-001 through FA-015 and FMB-001 through FMB-008. It covers Feature-Sliced Design, HTTP and authentication boundaries, private query caches and Issue Views across Workspace and Personal Space contexts. Slice names and routes are illustrative.

[Data Architecture](data-architecture.md) maps DA-001 through DA-015 and RDM-001 through RDM-011 to the logical PostgreSQL model, transaction boundaries, lifecycle rules and migration checks. Physical design remains open.

[API Architecture](api-architecture.md) records API-001 through API-014 and ARE-001 through ARE-008. It covers resource ownership, scoped queries, HTTP contracts and migration to `/api/v1`. Example routes are illustrative.

[Security Architecture](security-architecture.md) records SECARCH-001 through SECARCH-015, ISL-001 through ISL-014 and ARLS-001 through ARLS-010. It defines identity, session, authorization and PostgreSQL isolation requirements, separates static risks from runtime evidence and tracks decisions that supersede earlier deferrals.

[Infrastructure Architecture](infrastructure-architecture.md) records INFRA-001 through INFRA-015. It covers environment isolation, release approval, database operations, recovery, monitoring and agent permissions alongside current repository gaps.
The [product baseline](../product/README.md) governs intended behavior and scope. The principles guide how to deliver that behavior. The [root README](../../README.md) provides project and stack context.

## Applying the principles

1. Identify the affected [capabilities](../product/functional-requirements.md) and check [MVP scope](../product/scope.md). Follow their references to the [domain model](../product/domain-model.md), [business rules](../product/business-rules.md) and [permissions](../product/roles-and-permissions.md).
2. Use the relevant AP IDs to explain design choices. Check the [quality requirements](../product/non-functional-requirements.md) and identify how to verify the behavior and risks affected by the change.
3. Flag conflicts and consult the [deferred decisions](../product/deferred-decisions.md). Existing code and AI-generated suggestions cannot settle open product questions. Resolve those with the product owner before implementing the affected behavior.

Reconsideration triggers invite review. They do not authorize departures. Explain the evidence and trade-offs, track intentional exceptions and keep the documentation current when decisions change.

## Questions for detailed design

- Where should individual cross-module use cases and specialized reads be registered as features mature?
- Which page-local responsibilities warrant extraction as views evolve, and which public interfaces do their consumers need?
- Which fields, limits and group continuation contracts should each view and search operation expose (DD-019–021)?
- Which isolation and retry mechanisms best protect current permissions and the approved atomic counter under contention? How should imports preserve numbering (DD-015)?
- Which workloads and recovery exercises will verify the quality targets (DD-024)?

These questions leave exact module layouts, schemas, endpoint definitions, enforcement mechanisms and additional patterns open.

See the [Architecture Decision Records](../adr/README.md) for rationale, trade-offs and reconsideration criteria.
