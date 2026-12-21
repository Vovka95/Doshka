# ADR-003 — Feature-Sliced Frontend and State Management

**Status** Accepted  
**Date recorded** 2026-12-21

## Context

Boards share interactions while Workspace and personal queries differ.

## Decision

Import downward through App, Pages, Widgets, Features, Entities and Shared. Isolate peers and use public slice exports. TanStack Query owns server state. Prefer local React state and reserve Zustand for shared client state. Use React Hook Form and Zod for complex forms. Inject auth behavior into independent Shared HTTP transport.

## Alternatives Considered

FA-006–009 discourage mirrored server stores and direct Shared dependencies on Auth.

## Rationale

One cache owner simplifies reconciliation when access changes.

## Positive Consequences

Reusable slices can share transport without importing login logic.

## Negative Consequences and Trade-offs

Import enforcement and cache invalidation require ongoing tests.

## Reconsideration Criteria

Review recurring peer dependencies or duplicated state after adjusting interfaces.

## Implementation Status

Existing layers and forms provide a starting point. Entity slices and complete boundary enforcement remain unverified.

## References

AP-005, FA-001–015, FMB-001–008

[principles](../architecture/principles.md) · [frontend](../architecture/frontend-architecture.md) · [functional requirements](../product/functional-requirements.md) · [Open questions](../product/deferred-decisions.md)
