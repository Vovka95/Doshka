# ADR-015 — Background Processing Strategy

**Status** Accepted  
**Date recorded** 2026-12-21

## Context

Expiry must hold when cleanup runs late or replicas compete.

## Decision

Initially schedule inside NestJS. Enforce expiry at use and atomically recheck eligibility under narrow system and tenant scope. Coordinate exclusive claims, guard stale owners, checkpoint bounded batches and deduplicate effects. Resume overdue work after restart. Bound retries with backoff and escalate persistent failures.

## Alternatives Considered

SA-005 defers workers and queues until demonstrated need.

## Rationale

Keeping jobs near domain rules simplifies coordination while durable progress allows safe retries.

## Positive Consequences

Missed runs can catch up without repeating committed effects.

## Negative Consequences and Trade-offs

Jobs compete with requests and must tolerate deploy interruptions.

## Reconsideration Criteria

Consider workers or queues for measured contention, independent scaling or unmet durability needs.

## Implementation Status

Daily cleanup exists. General delivery guarantees, schedules and retry parameters remain open.

## References

SA-005, INFRA-015, ARLS-006, ARLS-008–009, NFR-REL-001–004

[infrastructure](../architecture/infrastructure-architecture.md) · [system](../architecture/system-architecture.md) · [security](../architecture/security-architecture.md) · [non functional requirements](../product/non-functional-requirements.md) · [Open questions](../product/deferred-decisions.md)
