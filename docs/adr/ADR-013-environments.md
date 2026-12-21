# ADR-013 — Infrastructure Providers and Environment Isolation

**Status** Accepted  
**Date recorded** 2026-12-21

## Context

Local work and review builds can accidentally reach real users or data.

## Decision

Use Docker Compose locally and disposable isolated Test services per run. Target Vercel SPA, Render API, Neon PostgreSQL and Resend for Production. Optional Preview requires separate API, database, credentials, origins, cookies, telemetry and delivery. Disable unsafe previews. Validate typed settings and target identity before use. Keep secrets in protected environment-specific storage and out of public Vite inputs. Capture local mail with Mailpit or equivalent and fake or capture tests. Live non-production checks require separate authorization, test credentials, synthetic content, allowlisted recipients and bounded sends.

## Alternatives Considered

INFRA-002 excludes database-name-only separation. INFRA-009 leaves permanent Staging uncommitted.

## Rationale

Isolation limits unintended delivery and protects live credentials during review.

## Positive Consequences

Parallel runs can reproduce failures without modifying developer data.

## Negative Consequences and Trade-offs

Separate bindings and resources increase provisioning and configuration checks.

## Reconsideration Criteria

Review provider limits, origin constraints or repeated isolation failures.

## Implementation Status

Compose and SPA routing exist. Provider configuration and isolation remain unverified.

## References

SA-006–008, INFRA-001–007, INFRA-009, NFR-SEC-011

[infrastructure](../architecture/infrastructure-architecture.md) · [system](../architecture/system-architecture.md) · [non functional requirements](../product/non-functional-requirements.md) · [Open questions](../product/deferred-decisions.md)
