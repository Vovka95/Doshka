# Implementation workflow

[Development guide](README.md) · [Plan and report formats](agent-prompt-templates.md) · [Operational boundaries](../ai/operational-boundaries.md)

## Investigate before editing

Start with the manually supplied issue, [root instructions](../../AGENTS.md) and applicable nested instructions. Inspect branch, status, diffs and relevant untracked work read-only. Follow the [context guide](../ai/context-guide.md) from approved requirements and permissions through contracts, implementation, tests, scripts and CI. Separate observed behavior, intended behavior, assumptions and unresolved decisions. Preserve existing work and stop for conflicts.

### IPE-001 — Planning Complexity

Choose by impact, uncertainty and dependencies. A one-line authorization change can require a Complex plan.

| Plan | Use when | Presentation |
| --- | --- | --- |
| Small | Narrow, understood and low risk | Brief outcome, evidence, edit, check and approval request |
| Standard | Several related steps or layers | Ordered steps with file, contract, risk and test detail |
| Complex | High impact, difficult dependencies or consequential decisions | Alternatives, increments, checkpoints, safeguards and verification per stage |

### IPE-002 — Implementation Plan Structure

Cover objective, relevant requirements, current implementation, affected areas, proposed changes, steps, verification, risks and required approvals at the chosen level of detail. **Stop and wait for explicit owner approval before any repository modification**, including documentation and automatic fixes. A task request alone grants no approval. Separate authorization still applies to restricted actions. The owner handles all Git mutations and task updates.

### IPE-003 — Affected Files

Name known paths and modules so the owner can assess impact. Refine implementation details as evidence improves within approved boundaries. Respect explicit file limits and pause for unverified targets.

### IPE-004 — Design Alternatives

For significant architecture, security, persistence or other consequential choices, compare viable options against the same requirements, risks and recovery costs. Recommend one and obtain the owner's decision to avoid implicit policy changes.

### IPE-005 — Implementation Increments

Divide complex changes into coherent steps with intermediate checks. At critical boundaries confirm results and remaining approvals before proceeding so failed assumptions surface early.

### IPE-006 — Test Implementation Order

Under the [testing strategy](../testing/testing-strategy.md) (TPS-006), write a failing test first for critical business logic and reproducible bugs to demonstrate the defect or rule. Elsewhere use a pragmatic order and update relevant tests with behavior changes. Report blocked verification.

### IPE-007 — Plan Deviations

Minor implementation refinements may proceed within approved scope. Stop for significant deviations, explain the difference and obtain explicit approval of an updated plan. Follow the [specification change procedure](task-specifications.md) if requirements change.

### IPE-008 — Verification Failures

Investigate the cause, correct relevant failures within authorized scope and rerun affected checks. Preserve assertions and gates. Report unrelated failures and their impact separately so the owner can prioritize follow-up.

### IPE-009 — Agent Self-review

Compare the complete diff and new files to scope and acceptance criteria. Check business rules, architecture, maintainability, security, data integrity, regressions and tests according to risk. Look for accidental edits and unsupported claims before handing off.

### IPE-010 — Implementation Report

Use the [report format](agent-prompt-templates.md) to summarize changes, decisions, evidence, omissions, failures, residual risks and Git state. Separate local results from CI and outstanding [review gates](code-review-and-release.md) so the owner knows what remains.

### IPE-011 — Plan Persistence

Simple plans can stay in chat or owner-maintained task notes. Persist justified complex, long-running or multi-session plans in an approved location. For a fresh session provide the [handoff](agent-prompt-templates.md) with decisions, progress and pending permissions. Recheck instructions, state, context and approvals before resuming because evidence may have changed.

### IPE-012 — Blocked Implementation

If the plan cannot be completed as approved, stop affected work. Describe the blocker, impact, viable alternatives and needed decision or permission. Wait for approval before changing course to protect the agreed scope.
