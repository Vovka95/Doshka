# Implementation workflow

[Development guide](README.md) · [Plan and report formats](agent-prompt-templates.md) · [Operational boundaries](../ai/operational-boundaries.md)

## Investigate before editing

Start with the manually supplied issue, [root instructions](../../AGENTS.md) and applicable nested instructions. Inspect branch, status, diffs and relevant untracked work read-only. Follow the [context guide](../ai/context-guide.md) from approved requirements and permissions through contracts, implementation, tests, scripts and CI. Separate observed behavior, intended behavior, assumptions and unresolved decisions. Preserve existing work and stop for conflicts.

### IPE-001 — Planning Complexity

Choose by impact, uncertainty and dependencies. A one-line authorization change can require a Complex plan. Every plan includes the ordered Commit Plan in IPE-005. A small task may use one concise increment.

| Plan | Use when | Presentation |
| --- | --- | --- |
| Small | Narrow, understood and low risk | Brief outcome, evidence, edit, check and approval request |
| Standard | Several related steps or layers | Ordered steps with file, contract, risk and test detail |
| Complex | High impact, difficult dependencies or consequential decisions | Alternatives, increments, checkpoints, safeguards and verification per stage |

### IPE-002 — Implementation Plan Structure

Cover objective, relevant requirements, current implementation, affected areas, proposed changes, steps, verification, risks and required approvals at the chosen level of detail. **Before any repository modification, including documentation and automatic fixes, stop for two explicit owner decisions.** The owner approves the complete plan and authorizes implementation of one identified increment only. The owner may combine both decisions in one message for the first increment. Neither the initial request nor plan approval alone authorizes edits. Separate authorization still applies to restricted actions. The owner handles all Git mutations and task updates.

### IPE-003 — Affected Files

For each increment name expected new and existing paths and modules so the owner can assess impact. Refine implementation details as evidence improves within approved boundaries. Respect explicit file limits and pause for unverified targets.

### IPE-004 — Design Alternatives

For significant architecture, security, persistence or other consequential choices, compare viable options against the same requirements, risks and recovery costs. Recommend one and obtain the owner's decision to avoid implicit policy changes.

### IPE-005 — Implementation Increments

Begin the Commit Plan with a concise, ordered overview of all planned commits. Follow it with a specification for each increment that covers the following items.

- Identifier, objective, scope and exclusions.
- Dependencies, expected files and corresponding automated tests.
- Verification criteria and expected intermediate repository state.
- Proposed [Conventional Commit](../engineering/code-quality-and-tooling.md#cqt-008--commit-conventions) message.

Choose cohesive changes the owner can understand and verify independently on top of earlier increments. Use responsibility, compatibility and reviewability to set boundaries without file or line quotas. Each increment corresponds to one atomic commit by default. Exceptions require explicit owner approval.

Each completed increment must compile, remain internally consistent and meet its verification criteria within scope. Preserve existing consumers, architectural boundaries, security and data integrity. Obtain explicit owner approval for any intermediate limitation and document its impact, risk and intended resolution. No limitation waives mandatory gates.

After the walkthrough, stop for [Human Review](code-review-and-release.md#crd-006--human-review-and-testing). Only after the owner accepts and commits the increment may the owner explicitly authorize the next one. Before starting it, inspect Git history, the previous commit and working tree read-only. Confirm the expected commit matches the accepted changes and the tree is clean. Stop on a mismatch, uncertainty or pending changes. A commit alone grants no authorization.

### IPE-006 — Test Implementation Order

Under the [testing strategy](../testing/testing-strategy.md) (TPS-006), write a failing test first for critical business logic and reproducible bugs to demonstrate the defect or rule. Elsewhere use a pragmatic order. Add or update automated tests in the same increment as the corresponding implementation. Cover later integration when it becomes available. If tests do not apply, explain why and specify the applicable validation. Report blocked verification under [CRD-008](code-review-and-release.md#crd-008--incomplete-verification).

### IPE-007 — Plan Deviations

Minor refinements may proceed within the authorized increment. Stop for material changes to the Commit Plan, including changes to scope, sequencing or dependencies. Explain the impact and obtain explicit owner approval of the revised plan and authorization for the affected increment before continuing. Follow the [specification change procedure](task-specifications.md) if requirements change.

### IPE-008 — Verification Failures

Investigate the cause and obtain explicit owner authorization for corrective work. Correct only the authorized causes within the current increment and rerun affected checks. Preserve assertions and gates. Report unrelated failures and their impact separately so the owner can prioritize follow-up.

### IPE-009 — Agent Self-review

For each increment compare its complete diff and new files to the authorized scope and acceptance criteria. Verify the expected intermediate state. For TypeScript changes inspect applicable project configurations and confirm which checks include affected source and test files. A successful build alone cannot establish test-file coverage. Check business rules, architecture, maintainability, security, data integrity, regressions and tests according to risk. Look for accidental edits and unsupported claims before handing off.

### IPE-010 — Implementation Report

Provide an **Implementation Walkthrough** for each increment. Focus on what changed, why and how it was verified. Scale detail to complexity and risk. Combine related fields when useful, cover all items below and briefly explain any that do not apply.

1. Objective and approved scope.
2. Files added, changed or removed and what changed.
3. Reasons for changes and key decisions.
4. Architecture and responsibilities.
5. Dependencies and data flow where applicable.
6. Recommended file reading order and what to inspect.
7. Automated verification, tests changed, commands and actual results. Separate local and CI evidence. Include failures, omissions, reasons and residual risks.
8. Manual verification steps, prerequisites and expected outcomes.
9. Deviations, blockers and unresolved issues.
10. Review and commit readiness, including self-review, Git state, proposed message and outstanding gates.
11. Overall Commit Plan progress by increment.

Distinguish implementation completed, verification completed, awaiting Human Review, owner accepted, owner committed and next increment authorization pending. Report only observed milestones. Never infer acceptance or a commit from readiness. Refresh the walkthrough after corrections and stop again for review.

### IPE-011 — Plan Persistence

Keep handoffs compact and usable without prior chat history. Link to standing rules and include the task-specific requirements, decisions and evidence the recipient needs. For independent review use the [review handoff](agent-prompt-templates.md#independent-review-handoff).

Simple plans can stay in chat or owner-maintained task notes. Persist justified complex, long-running or multi-session plans in an approved location. For a fresh session provide the [handoff](agent-prompt-templates.md) with the approved Commit Plan, completed increments and commits, decisions, verification evidence and gaps, current authorization, review and correction status, remaining increments and pending decisions or permissions. A handoff grants no authorization. Recheck instructions, state, context and approvals before resuming because evidence may have changed.

### IPE-012 — Blocked Implementation

If the plan cannot be completed as approved, stop affected work. Describe the blocker, impact, viable alternatives and needed decision or permission. Wait for approval before changing course to protect the agreed scope.
