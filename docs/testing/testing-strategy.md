# Testing strategy

[Testing guide](README.md)

## Choose evidence for the change

**TPS-001 — Risk.** Rank failures by impact and likelihood. Start with business invariants, security, durable data and critical journeys. A membership change warrants checks for leaked data and lost authorship even when the visible change is small.

**TPS-002 — Distribution.** Use the lowest level that reliably exposes the failure. Add layers when each catches a distinct risk. No fixed suite ratio applies.

| Level | Evidence for a membership removal |
|---|---|
| Unit | Actor may manage this target role |
| Module integration | Real use case coordinates permission and cleanup services |
| PostgreSQL integration | Cleanup commits atomically and revoked access fails under RLS |
| HTTP API | A subsequent private resource request discloses nothing |
| Component and Frontend integration | Revocation clears visible data even after a late response |
| Browser E2E | A second signed-in user loses access through the real stack |

**TPS-003 — Coverage.** Require meaningful assertions for critical cases. Inspect uncovered branches alongside scenario gaps because execution alone proves little. Measure a reproducible baseline before considering numerical thresholds.

**TPS-004 — Behavior.** Assert public results and invariants so refactoring remains safe. Check persisted assignments and authorship rather than private helper calls.

**TPS-005 — Scenario selection.** Pair success with risk-relevant invalid input, boundaries, denied authority and dependency failures. Assert absence of forbidden side effects, including after partial failure.

## Build and maintain confidence

**TPS-006 — Test first.** Prefer writing the failing example first for critical logic and reproducible bugs to clarify the intended outcome. Other changes may use a pragmatic development order.

**TPS-007 — Regression.** When practical, reproduce the defect in a test before fixing it and rerun the same case afterward. If reproduction is unsafe or elusive, document the limitation and cover the nearest reliable behavior.

**TPS-008 — Doubles.** Fake external effects or a dependency whose replacement has a clear isolation benefit. Exercise the real integration when it determines correctness. A repository stub cannot prove locking.

**TPS-009 — Determinism.** Give each test independent data, controlled time and predictable dependencies. Run cases alone and in varying order to expose shared state. Seed generated inputs and record the seed for reproduction.

**TPS-010 — Traceability.** Link critical acceptance criteria to [functional requirements](../product/functional-requirements.md) and [business rules](../product/business-rules.md) in a scenario name or review note. For example, FR-PRJ-007 and BR-PRJ-004 explain why an empty eligible set returns 0%. Avoid duplicate tracking for routine assertions.

**TPS-011 — Existing debt.** Inventory runnable suites, failures, duration, coverage and missing critical paths. Before risky edits, add tests around affected behavior, checking expectations against approved rules to avoid preserving bugs. Plan remaining critical gaps as separate backlog tasks.

**TPS-012 — Flakiness.** Capture inputs, order and diagnostics, identify the cause and fix it. Retries may aid diagnosis only. Preserve the original failure. Temporary isolation requires explicit justification and a linked backlog task. Report the resulting gap at review.
