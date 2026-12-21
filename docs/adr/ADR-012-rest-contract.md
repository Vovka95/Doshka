# ADR-012 — REST API and OpenAPI Contract Generation

**Status** Accepted  
**Date recorded** 2026-12-21

## Context

Independently released clients must distinguish empty results from denied or failed requests.

## Decision

Version plural resources under /api/v1 with Workspace scope in paths and UUIDs. PATCH ordinary changes and expose business commands via /actions/:action. Strictly validate request DTOs. Return direct response DTOs, meaningful HTTP statuses and sanitized RFC 9457 errors with stable codes, correlation IDs and applicable field errors. Bound collections and cursor-page large or changing sets with items and pageInfo. Combine typed filters by OR within fields and AND across fields. Page groups independently where needed. Verify OpenAPI from controllers and DTOs and generate TypeScript contracts while retaining Axios and TanStack Query.

## Alternatives Considered

Reconstructed. Handwritten duplicate contracts avoid generation but can silently drift.

## Rationale

A verified schema makes incompatible representation changes visible before release.

## Positive Consequences

Clients can reuse types and failure handling.

## Negative Consequences and Trade-offs

Generation needs freshness checks and cannot prove authorization or runtime validity.

## Reconsideration Criteria

Review unmet interaction or latency requirements after query and contract improvements.

## Implementation Status

Legacy routes require compatible migration. Generated contract coverage is unverified and DD-019–021 retain field and search details.

## References

AP-006, API-001–014, ARE-001–008, FA-009

[api](../architecture/api-architecture.md) · [principles](../architecture/principles.md) · [frontend](../architecture/frontend-architecture.md) · [non functional requirements](../product/non-functional-requirements.md) · [Open questions](../product/deferred-decisions.md)
