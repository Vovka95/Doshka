# ADR-011 — Personal Space and Shared Issue Views

**Status** Accepted  
**Date recorded** 2026-12-21

## Context

One user may track assigned and created work across unrelated workflows.

## Decision

Aggregate original authorized Issues and route edits through their Workspace. Today and Upcoming require assignment and incomplete work. Compose List and Board over shared backend filtering, sorting, grouping and pagination. Group global statuses by category and Workspace statuses by concrete status. Choose destinations from the Issue’s workflow. Persist private View Preferences per user and context. Scope caches by identity, access, context and query. Clear lost access and reject late results.

## Alternatives Considered

Data Architecture excludes personal copies. FMB-003 favors backend queries over loading entire collections.

## Rationale

One authoritative Issue prevents divergent edits and keeps access checks at the source.

## Positive Consequences

Layouts share criteria while retaining independent context preferences.

## Negative Consequences and Trade-offs

Revocation and partially loaded groups complicate cache reconciliation.

## Reconsideration Criteria

Review measured cross-tenant query costs or new sharing requirements.

## Implementation Status

Placeholder routes exist. Shared views remain targets and DD-018–021 leave overlap, Board behavior and query details open.

## References

BMB-005–006, FA-010–011, FA-014, FMB-002–007, RDM-010, ARE-002–003, ARE-008, ARLS-005, VW-009

[frontend](../architecture/frontend-architecture.md) · [backend](../architecture/backend-architecture.md) · [data](../architecture/data-architecture.md) · [api](../architecture/api-architecture.md) · [security](../architecture/security-architecture.md) · [domain model](../product/domain-model.md) · [Open questions](../product/deferred-decisions.md)
