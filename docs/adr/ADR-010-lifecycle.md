# ADR-010 — Archiving, Soft Delete and Historical Authorship

**Status** Accepted  
**Date recorded** 2026-12-21

## Context

A retired Project can still have active Issues. Removing an author must preserve history.

## Decision

Keep archivedAt and deletedAt separate. Archived Projects and Issues remain readable and require unarchive to edit. Project archive leaves Issues accessible. Parent archive includes children. Exclude deleted records from ordinary reads and search. Allow authorized Workspace, Project and Issue restoration within 30 days preserving independent archive state. Apply explicit delete-or-keep choices to related Issues and children. Preserve authorship separately from current assignments.

## Alternatives Considered

RDM-011 limits cascades by relationship. Universal cascades would bypass user choices.

## Rationale

Recovery needs enough information to distinguish prior archival from deletion.

## Positive Consequences

Restoration can preserve context without granting former members access.

## Negative Consequences and Trade-offs

Reads must account for ancestor state and restoration can encounter changed relationships.

## Reconsideration Criteria

Review revised retention obligations or evidence of ambiguous restoration outcomes.

## Implementation Status

Identity cascades establish no domain policy. DD-008, DD-012–014 and DD-022 retain restoration and purge questions.

## References

DA-007, DA-015, RDM-002–003, RDM-008, RDM-011, ISL-013, BR-DEL-001

[data](../architecture/data-architecture.md) · [security](../architecture/security-architecture.md) · [business rules](../product/business-rules.md) · [Open questions](../product/deferred-decisions.md)
