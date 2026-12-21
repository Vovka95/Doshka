# ADR-014 — Controlled Deployment and Database Migrations

**Status** Accepted  
**Date recorded** 2026-12-21

## Context

Existing browsers, jobs and rollback versions may overlap a schema change.

## Decision

Validate the release branch revision in isolation and require human review and explicit release approval. Rehearse reviewed TypeORM migrations through separate Migration credentials with Production synchronization disabled. Expand compatibly, backfill resumably, validate and switch consumers before retiring old structures. Check health and smoke tests. Obtain human authorization for compatible application rollback or forward fix. Plan database recovery separately.

## Alternatives Considered

INFRA-008 excludes automatic promotion on merge alone. INFRA-011 separates rollback from automatic schema reversal.

## Rationale

Reverting code cannot safely undo intervening writes.

## Positive Consequences

Compatible artifacts keep recovery options available.

## Negative Consequences and Trade-offs

Multiple schema versions extend maintenance and large backfills may hold locks.

## Reconsideration Criteria

Review rehearsal failures, unacceptable lock durations or lost rollback compatibility.

## Implementation Status

Migration tooling exists. Production gates and rehearsed recovery remain unverified.

## References

INFRA-007–008, INFRA-010–011, DA-014, NFR-DAT-001–003

[infrastructure](../architecture/infrastructure-architecture.md) · [data](../architecture/data-architecture.md) · [non functional requirements](../product/non-functional-requirements.md) · [Open questions](../product/deferred-decisions.md)
