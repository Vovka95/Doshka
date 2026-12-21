# Non-functional requirements

[Product guide](README.md)

All targets are initial MVP engineering objectives, not guarantees about existing production. Measurements, verification scenarios and technical implementation are defined during architecture and feature planning.

## Scale and performance

- NFR-SCL-001 — Plan for 1,000 registered users, up to 50 members per workspace and 10,000 issues per workspace as initial capacity targets, not automatic user-facing hard limits.
- NFR-SCL-002 (provisional workload assumptions) — 100 projects per workspace and 50 concurrent users can be used as initial test-planning assumptions until detailed workloads are confirmed.
- NFR-PERF-001 — Core Web Vitals targets at the 75th percentile: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1.
- NFR-PERF-002 — Initial API response-time targets: p95 reads ≤ 300 ms, writes ≤ 500 ms, search ≤ 500 ms. Define measurement boundary, representative endpoints, load, data sizes and treatment of cold starts before interpreting results.
- NFR-PERF-003 (derived) — Use bounded data retrieval and suitable pagination/queries for large collections. Avoid preventable performance regressions. No prescribed protocol or caching system.

## Availability and recovery

- NFR-AVL-001 — Target 99.5% monthly availability (approximately 3 hours 36 minutes of downtime in a 30-day month). Define measurement and exclusions during operations design.
- NFR-REC-001 — RPO ≤ 24 hours. Acceptable maximum data loss in the recovery scenario.
- NFR-REC-002 — RTO ≤ 4 hours. Target time to restore service in the recovery scenario.
- These are initial objectives, not verified SLAs. Backup capability and restore exercises must be validated before claiming compliance.

## User experience and compatibility

- NFR-UX-001 — Desktop-first responsive web application, with tablet and mobile support.
- NFR-ACC-001 — Target WCAG 2.2 AA accessibility for MVP.
- NFR-LOC-001 — English-only MVP. Architecture ready for more languages and locale-aware formatting. No additional translation is committed.
- NFR-BRW-001 — Support the latest two stable major versions of Chrome, Safari, Firefox and Edge.
- NFR-UX-002 (derived quality expectation) — Clear loading, empty, error, authorization and connection-loss states. Support keyboard interaction and visible focus. Theme preference support is included in FR-USR-002. Exact theme behavior is a design detail.
- NFR-OFF-001 — Online-first. Handle connection loss and failed requests correctly. Do not promise full offline editing/synchronization.

## Security

- NFR-SEC-001 — Enforce authentication and authorization on the server.
- NFR-SEC-002 — Isolate workspace data. Reject unauthorized cross-workspace access.
- NFR-SEC-003 — Store passwords with a suitable secure password hash, never plaintext.
- NFR-SEC-004 — Use HTTPS for production traffic.
- NFR-SEC-005 — Secure session and token lifecycle, including revocation and account recovery.
- NFR-SEC-006 — Protect against relevant common web application threats.
- NFR-SEC-007 — Validate untrusted inputs at trusted boundaries.
- NFR-SEC-008 — Protect sensitive operations from abuse via suitable rate limiting and other controls.
- NFR-SEC-009 — Keep secrets out of source control and public/client-side artifacts.
- NFR-SEC-010 — Exclude passwords, tokens and unnecessary personal or sensitive content from logs.
- NFR-SEC-011 — Isolate local/test/production configuration, credentials, data and side effects.
- NFR-SEC-012 — Check dependencies for security vulnerabilities and manage upgrades.
- Follow [Security](../architecture/security-architecture.md) for password hashing, session controls and RLS from first workspace persistence, and [Infrastructure](../architecture/infrastructure-architecture.md) for environment isolation, releases, Sentry, uptime and recovery. Exact rate thresholds and operating parameters still need design. Existing vulnerabilities must be handled through a separate prioritized remediation process.

## Reliability and data integrity

- NFR-REL-001 — Predictable failure handling and meaningful errors without leaking secrets.
- NFR-REL-002 — Preserve domain consistency during critical multi-entity operations, using atomicity where required.
- NFR-REL-003 — Account for concurrent operations and conflicting updates.
- NFR-REL-004 — Correctly handle lost connectivity and partial failures.
- NFR-DAT-001 — Maintain referential integrity and domain invariants.
- NFR-DAT-002 — Enforce suitable persistent-data constraints in addition to application validation.
- NFR-DAT-003 — Plan safe, reviewable database migrations and protect existing data.
- NFR-DAT-004 — Maintain production backups suitable for recovery objectives.
- NFR-DAT-005 — Test restoration, not merely backup creation.
- NFR-DAT-006 — Protect production data from unauthorized development/test access and destructive operations.

## Testing, observability and maintainability

- NFR-TST-001 — Risk-based testing with unit, integration and end-to-end tests. Prioritize critical business rules, authorization, tenant isolation, authentication, domain invariants, data consistency and primary user flows.
- NFR-TST-002 (derived) — Choose test coverage according to risk. Establish acceptance criteria from functional requirements and business rules. A percentage alone is not evidence of quality.
- NFR-OBS-001 — Structured logs.
- NFR-OBS-002 — Frontend/backend error tracking.
- NFR-OBS-003 — Health checks.
- NFR-OBS-004 — Correlation IDs for related requests/events.
- NFR-OBS-005 — Uptime monitoring.
- NFR-MNT-001 — Maintain understandable module boundaries and consistent engineering conventions.
- NFR-MNT-002 — Keep architecture and product documentation current.
- NFR-MNT-003 — Avoid unnecessary coupling, cyclic dependencies and premature complexity.
- NFR-MNT-004 — Track technical debt and intentional exceptions. Make changes reviewable.
- No monitoring vendor, testing library, deployment provider change, service decomposition or implementation pattern is approved by this product document.

See DD-024 in [Deferred decisions](deferred-decisions.md) for measurement decisions.
