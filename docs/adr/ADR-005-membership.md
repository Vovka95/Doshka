# ADR-005 — Workspace Authorization and Membership Model

**Status** Accepted  
**Date recorded** 2026-12-21

## Context

A user can administer one Workspace and only view another.

## Decision

Deny by default. Resolve current Membership and its single Owner, Admin, Member or Viewer role server-side on each operation. Check actor, target, resource and lifecycle at mutation time. Keep exactly one Owner per active Workspace through atomic transfer to a revalidated member. The former Owner becomes Admin. End departing tenures and require fresh invitations and Memberships on return.

## Alternatives Considered

Reconstructed. Token-only role claims can retain obsolete privileges.

## Rationale

Immediate permission changes require authoritative grants independent of token lifetime.

## Positive Consequences

Historical tenures survive without reviving old rights.

## Negative Consequences and Trade-offs

Fresh checks add reads and transfers must serialize with departure.

## Reconsideration Criteria

Review if custom roles, teams or independent Project access gain approval.

## Implementation Status

Membership persistence is prospective. Unavailable Owners during restoration remain open under DD-008.

## References

SECARCH-006–008, ARLS-001–002, ARLS-007–009, RDM-001–004, BMB-003, AUTHZ-001–010

[security](../architecture/security-architecture.md) · [data](../architecture/data-architecture.md) · [backend](../architecture/backend-architecture.md) · [roles and permissions](../product/roles-and-permissions.md) · [Open questions](../product/deferred-decisions.md)
