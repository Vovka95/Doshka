# ADR-006 — Identity, Registration and Account Lifecycle

**Status** Accepted  
**Date recorded** 2026-12-21

## Context

An abandoned signup must never let another party set credentials for a verified user.

## Decision

Verify email before password setup and activation. Throttle neutral resends and invalidate obsolete proofs. Hash and atomically consume single-use proofs lasting 24 hours for registration and 30 minutes for reset or email change. Require at least 15 characters for single-factor passwords, support at least 64, paste and password managers, block common or compromised passwords and avoid composition rules and scheduled changes. Use Argon2id and migrate bcrypt safely. Reset revokes all Sessions and requires Login. Bind sensitive reauthentication to the operation for at most five minutes.

**Pre-MVP clarification.** The [SECARCH-005 transition exception](../architecture/security-architecture.md#controlled-pre-mvp-authentication-transition) permits omitting legacy credential compatibility and access continuity only for test identities explicitly retired under a separately approved procedure.

Block deletion for active Workspace Owners. Revoke Sessions, terminate Memberships, clear assignments and leads and preserve authorship. Allow 30 days for dedicated recovery followed by Login and new invitations. Reserve email until expiry and applicable disposal. Keep stable User identity for future OAuth/OIDC outside MVP. Never auto-link by email.

## Alternatives Considered

Security Architecture excludes pre-proof password establishment and email-only provider linking because neither establishes control of both credentials.

## Rationale

Proof before activation prevents an attacker from preselecting a victim’s password.

## Positive Consequences

Recovery can restore identity without restoring revoked access.

## Negative Consequences and Trade-offs

Mail delays interrupt signup and recovery. Hash migration must preserve access for retained identities and future Production users.

## Reconsideration Criteria

Review before federation or changes to recovery assurance or retention.

## Implementation Status

Security documents bcrypt and differing password and reset settings. Recovery proof and disposal details remain open.

## References

SECARCH-005, SECARCH-010–012, ISL-001–003, ISL-007–014, BR-AUTH-010

[security](../architecture/security-architecture.md) · [data](../architecture/data-architecture.md) · [business rules](../product/business-rules.md) · [Open questions](../product/deferred-decisions.md)
