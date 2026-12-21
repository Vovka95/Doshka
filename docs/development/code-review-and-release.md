# Code review and release

[Development guide](README.md) · [Review, report and PR formats](agent-prompt-templates.md) · [Testing and CI](../testing/test-infrastructure-and-ci.md)

After [agent self-review](implementation-workflow.md) and reporting, the owner reviews and tests the change, obtains any independent review and verifies corrections before integration.

### CRD-001 — Independent AI Code Review

Require a separate AI assessment for every complex or high-risk task, including consequential authorization, isolation or migration changes. For other work use it when uncertainty or regression exposure warrants a second assessment. A fresh review session helps challenge implementation assumptions.

### CRD-002 — Review Mode

Supply the task, approved scope, review target and available evidence. Inspect without editing, auto-fixing or running commands that write artifacts. Cite file and line or section, evidence, impact, severity and recommended correction so another person can verify the finding.

### CRD-003 — Review Scope

For repository changes, trace acceptance criteria through the diff and affected dependencies. For standalone read-only investigations, check the findings against the acceptance criteria and supporting evidence, including assumptions, limitations and unresolved questions. Assess correctness, scope, architecture, maintainability, security, data integrity, regressions and test coverage according to risk. Compare with [engineering standards](../engineering/README.md) and explicitly identify unverified paths.

### CRD-004 — Finding Severity

Classify confirmed defects, potential risks and optional improvements separately from severity. Explain likelihood and impact so the owner can judge urgency.

| Severity | Typical impact |
| --- | --- |
| Critical | Severe exposure, cross-workspace compromise or irreversible data loss |
| High | Material security weakness or broken essential behavior |
| Medium | Meaningful but bounded defect or regression risk |
| Low | Limited impact, such as a minor maintainability issue |
| Suggestion | Optional improvement with no established defect |

### CRD-005 — Review Resolution

Critical and High findings block merge until resolved and rechecked. Resolve other findings or explicitly defer them according to impact to related owner-managed backlog tasks. Record rationale and remaining risk. A deferral cannot waive a required gate. Corrections follow the approved planning process.

### CRD-006 — Human Review and Testing

The owner reviews every task and performs relevant local manual checks, scaling depth to complexity and risk. Exercise affected user journeys and failure paths where applicable. Record results so reviewers can distinguish manual evidence from automation.

### CRD-007 — Definition of Done

Standalone read-only investigations follow [TLO-008](task-lifecycle.md#tlo-008--task-completion) for completion. For implementation tasks, use this shared checklist with task-specific acceptance criteria. Check the final integration item after merge.

- [ ] Approved scope and acceptance criteria verified, including relevant negative cases.
- [ ] Applicable design, engineering, security, data and documentation obligations met.
- [ ] Relevant tests updated and verification evidence reviewed against required gates.
- [ ] Self-review, owner review, applicable manual checks and required independent review complete.
- [ ] Findings resolved or permissibly deferred, with residual risk recorded and no blockers.
- [ ] Required development PR checks passed for the reviewed revision and the owner approved integration.
- [ ] Owner merged into dev.

### CRD-008 — Incomplete Verification

Report each skipped, unavailable or failed check, reason, affected behavior and residual risk. Critical gaps and failed required gates block affected functionality or integration. Never count missing evidence as a pass. Apply [TIC-007 and TIC-008](../testing/test-infrastructure-and-ci.md) even while the [workflow](../../.github/workflows/pr-checks.yml) only installs, lints and builds. Neither workspace test step runs in CI. Record any authorized equivalent evidence and outstanding requirements explicitly.

### CRD-009 — Pull Request Description

Use the [PR template](agent-prompt-templates.md) to connect the task, summary, scope, decisions and verification results. Include relevant visual evidence, migration impact and residual risks. Redact sensitive data. Explain omissions so reviewers can assess readiness.

### CRD-010 — Git Ownership

The owner performs all Git mutations, including branch creation and switching, staging, commits, pushes, PR creation and merges, and manually updates task records. Agents may inspect read-only and prepare requested text. Plan approval never transfers these operations. Follow [operational boundaries](../ai/operational-boundaries.md).

### CRD-011 — Task Completion Verification

Verify standalone read-only investigations under [TLO-008](task-lifecycle.md#tlo-008--task-completion). For implementation tasks, follow feature/fix → dev → main via PRs. After required checks and owner approval, merge the task branch into dev. The owner marks Done only when the entire checklist holds. Track deployment separately because several tasks may form one release.

### CRD-012 — Release Workflow

1. The owner opens a coherent dev → main release PR. Validate the exact candidate in isolation, including relevant extended suites, migration rehearsals, recovery readiness, smoke checks and stop conditions. Reverify changed revisions.
2. Require explicit owner release approval. Deploy after integration into main. Merge alone cannot authorize deployment. Hosted enforcement and triggers remain unverified.
3. Keep Production operations separately controlled. Authorized operators use reviewed migrations with separate Migration authority, synchronization disabled and compatibility across versions. Expand, backfill resumably, validate and switch before retiring old structures.
4. Check liveness, readiness and safe read-only application behavior without real external effects. Stop on failure and obtain human authorization for compatible rollback or forward repair. Plan database recovery separately from application rollback.

Apply [TIC-013](../testing/test-infrastructure-and-ci.md), [environment separation](../adr/ADR-013-environments.md), [deployment and migrations](../adr/ADR-014-releases.md) and [recovery](../adr/ADR-016-recovery.md) to protect live data.
