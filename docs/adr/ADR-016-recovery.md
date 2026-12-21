# ADR-016 — Observability, Backup and Recovery

**Status** Accepted  
**Date recorded** 2026-12-21

## Context

A responsive process can still fail user requests or lack recoverable data.

## Decision

Correlate redacted structured provider logs using correlation IDs with release and environment signals in Sentry. Monitor SPA and API independently over HTTPS. Separate process liveness from bounded dependency readiness and withhold unready traffic. Verify managed recovery and supplement with encrypted independently protected backups according to risk and gaps. Monitor backup age and failures. Time isolated restoration exercises and validate data and access. Target RPO ≤ 24 hours, RTO ≤ 4 hours and 99.5% monthly availability.

## Alternatives Considered

Reconstructed. Provider-only monitoring and untested backups reduce setup but leave external reachability and recovery time uncertain.

## Rationale

Independent checks observe user-facing outages and drills test recovery assumptions.

## Positive Consequences

Operators can trace failures and measure recovery gaps.

## Negative Consequences and Trade-offs

Telemetry needs scrubbing and protected backups and drills consume resources.

## Reconsideration Criteria

Review missed objectives, alert gaps or plan and schema changes.

## Implementation Status

Objectives remain unverified. Provider coverage, restore timings and DD-024 measurement details require evidence.

## References

SA-009, INFRA-012–014, NFR-REC-001–002, NFR-OBS-001–005, NFR-AVL-001

[infrastructure](../architecture/infrastructure-architecture.md) · [system](../architecture/system-architecture.md) · [non functional requirements](../product/non-functional-requirements.md) · [Open questions](../product/deferred-decisions.md)
