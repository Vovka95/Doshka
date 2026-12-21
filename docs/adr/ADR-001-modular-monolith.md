# ADR-001 — Modular Monolith, Monorepo and Technology Stack

**Status** Accepted  
**Date recorded** 2026-12-21

## Context

Small teams need coordinated changes across membership, Issues and the UI.

## Decision

Keep one modular NestJS backend and an independently deployed React/Vite SPA. Retain TypeScript, TypeORM, PostgreSQL and Docker Compose. Evolve webApi and webClient incrementally in the npm workspaces monorepo alongside infrastructure and docs. Keep internals private.

## Alternatives Considered

Documented in AP-001–003 and AP-010. Microservices and stack replacements require demonstrated need and approval. A full rewrite risks continuity.

## Rationale

One process simplifies failure handling. One repository makes cross-application changes reviewable.

## Positive Consequences

Existing flows can survive small, testable upgrades.

## Negative Consequences and Trade-offs

Backend modules share failures and releases. Separate SPA releases still require contract compatibility.

## Reconsideration Criteria

Review for measured scaling limits, independent release needs, repository access constraints or unsupported dependencies.

## Implementation Status

Both workspaces exist. Production topology remains unverified.

## References

AP-001–003, AP-009–010, SA-001–004

[principles](../architecture/principles.md) · [system](../architecture/system-architecture.md) · [vision](../product/vision.md) · [Open questions](../product/deferred-decisions.md)
