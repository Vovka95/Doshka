# ADR-004 — Shared Database and PostgreSQL Row-Level Security

**Status** Accepted  
**Date recorded** 2026-12-21

## Context

A pooled connection may serve users with different tenant grants.

## Decision

Share one database and schema per environment. Record Workspace ownership explicitly and constrain references within it. Combine application authorization with PostgreSQL RLS from first Workspace persistence. Bind verified identity and authorized scope locally to each transaction and use its manager throughout. Deny missing context. Separate Migration from least-privilege Runtime without ownership or RLS bypass.

## Alternatives Considered

Reconstructed. Per-tenant databases separate storage but complicate authorized personal reads.

## Rationale

Constraints reject invalid links and RLS limits exposure from missed query predicates.

## Positive Consequences

Cross-Workspace projections can use one relational store.

## Negative Consequences and Trade-offs

Policy recursion, privileged paths and connection reuse require dedicated PostgreSQL tests.

## Reconsideration Criteria

Review changed sharing requirements or demonstrated isolation or workload limits.

## Implementation Status

The documented schema covers identity only. Physical policies and locking remain open.

## References

SA-003, DA-002, DA-004, RDM-007, SECARCH-009, ARLS-001–006, ARLS-010

[system](../architecture/system-architecture.md) · [data](../architecture/data-architecture.md) · [security](../architecture/security-architecture.md) · [non functional requirements](../product/non-functional-requirements.md) · [Open questions](../product/deferred-decisions.md)
