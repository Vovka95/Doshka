# ADR-008 — Workspace-scoped Issue Identifiers

**Status** Accepted  
**Date recorded** 2026-12-21

## Context

Prefix edits change displayed keys and Project moves preserve numbering.

## Decision

Address Issues by immutable UUID. Display the current Workspace prefix and allocated number. Atomically increment the dedicated Workspace IssueCounter and insert in one transaction with unique Workspace and number pairs. Publish after commit. Allow gaps and never recycle committed numbers, even after deletion. Rolled-back values were never allocated.

## Alternatives Considered

Data Architecture rules out reseeding from surviving Issues because deletion can hide the highest allocation.

## Rationale

One counter spans standalone and Project Issues without tying identity to presentation.

## Positive Consequences

Links survive renames and simultaneous creates cannot commit duplicate numbers.

## Negative Consequences and Trade-offs

Creates serialize per Workspace and old display strings can become stale.

## Reconsideration Criteria

Review measured contention or new import and historical lookup needs.

## Implementation Status

Issue persistence is prospective. DD-007 prefix details and DD-015 import handling remain open.

## References

DA-001, DA-005–006, DA-011, RDM-006, ARE-001, ISS-017, WS-007

[data](../architecture/data-architecture.md) · [api](../architecture/api-architecture.md) · [domain model](../product/domain-model.md) · [Open questions](../product/deferred-decisions.md)
