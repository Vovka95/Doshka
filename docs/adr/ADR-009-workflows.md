# ADR-009 — Configurable Workflow Persistence

**Status** Accepted  
**Date recorded** 2026-12-21

## Context

Teams rename statuses while progress and personal views depend on stable semantics.

## Decision

Share Workflow and WorkflowStatus models. Initialize distinct Issue and Project workflows per Workspace. Map ordered configurable statuses to fixed categories for their type. Keep every required category populated and a valid default. Warn on category changes and atomically replace affected references within the same Workspace and workflow.

## Alternatives Considered

Reconstructed. Fixed status enums simplify validation but prevent team-defined concrete statuses.

## Rationale

Category semantics survive renaming and distinguish Issue Unstarted from Project Planned.

## Positive Consequences

Progress and global grouping remain comparable across teams.

## Negative Consequences and Trade-offs

Reclassification can change computed results and replacement may touch many rows.

## Reconsideration Criteria

Review if new workflow types or category rules break shared invariants.

## Implementation Status

Logical design only. Initial names and normalization remain open under DD-016–017.

## References

RDM-005, RDM-007, DA-004, BMB-002, BR-CFG-001–005

[data](../architecture/data-architecture.md) · [backend](../architecture/backend-architecture.md) · [business rules](../product/business-rules.md) · [Open questions](../product/deferred-decisions.md)
