# ADR-007 — JWT, Session Management and Token Rotation

**Status** Accepted  
**Date recorded** 2026-12-21

## Context

Logout must invalidate access even while a signed token remains valid.

## Decision

Keep 15-minute JWT Access Tokens in memory and opaque high-entropy Refresh Tokens in protected HttpOnly cookies with CSRF controls. Store only refresh hashes. Check live server Sessions on every protected request. End after one idle hour or 24 hours absolute, whichever comes first. Background refresh cannot extend activity. Serialize atomic rotation across coordinated tabs. Distinguish races and lost responses from confirmed replay, which revokes that Session. Support targeted and global revocation. Password and email changes revoke other Sessions and rotate current credentials.

## Alternatives Considered

Reconstructed. Stateless JWT validation alone delays termination until expiry.

## Rationale

Live checks make revocation effective immediately while rotation limits continued use of spent secrets.

## Positive Consequences

Users can end one Session independently.

## Negative Consequences and Trade-offs

Every request depends on Session availability. Concurrent refresh can cause false replay alarms.

## Reconsideration Criteria

Review evidence of replay misclassification, browser incompatibility or Session lookup bottlenecks.

## Implementation Status

AuthSession exists. Replay classification, activity signals and tab protocol remain open.

## References

SECARCH-001–004, SECARCH-013, ISL-004–006, ISL-009–011, FR-IAM-007–009

[security](../architecture/security-architecture.md) · [frontend](../architecture/frontend-architecture.md) · [functional requirements](../product/functional-requirements.md) · [Open questions](../product/deferred-decisions.md)
