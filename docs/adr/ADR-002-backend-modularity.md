# ADR-002 — Domain-oriented Backend Modules

**Status** Accepted  
**Date recorded** 2026-12-21

## Context

Removing a member clears assignments and leadership while retaining authorship.

## Decision

Organize by capability. Workspaces owns access policy. Use exported interfaces and directed, acyclic dependencies. Application services handle simple work with TypeORM directly. Dedicated use cases coordinate complex operations and transactions. Extract rules or repositories when complexity warrants it. Keep entities behind DTOs.

## Alternatives Considered

AP-004 leaves strict DDD, Clean Architecture and CQRS open. BA-005 allows specialized persistence where useful.

## Rationale

A single coordinator can enforce the whole removal rule while each module controls its writes.

## Positive Consequences

Tests can exercise the operation through public boundaries.

## Negative Consequences and Trade-offs

Coordinators require explicit transaction propagation and careful import review.

## Reconsideration Criteria

Review if rules scatter, cycles recur or tests require unrelated internals.

## Implementation Status

Auth and Users exist. The broader business map and exact imports remain prospective.

## References

AP-004, BA-001–012, BMB-001–007, BR-WS-004–006

[principles](../architecture/principles.md) · [backend](../architecture/backend-architecture.md) · [business rules](../product/business-rules.md) · [Open questions](../product/deferred-decisions.md)
