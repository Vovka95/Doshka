# Code review and release

[Development guide](README.md) · [Review, report and PR formats](agent-prompt-templates.md) · [Testing and CI](../testing/test-infrastructure-and-ci.md)

Follow [implementation and self-review](implementation-workflow.md) for each increment, then Human Review under CRD-006 before each commit. Apply CRD-001 to the complete task before opening a development PR.

### CRD-001 — Independent AI Code Review

After the owner commits all increments, the implementing agent must self-review the cumulative change and verify the complete task against its acceptance criteria, including interactions across increments. Run applicable authorized checks and report results and gaps under CRD-008. Every implementation task, including single-increment and documentation-only changes, then requires independent read-only AI review before the owner opens a development PR into dev.

For standalone read-only investigations, require independent review for complex or high-risk work, including consequential authorization, isolation or migration assessments. Otherwise use it when uncertainty or regression exposure warrants a second assessment. A fresh review session helps challenge implementation assumptions.

### CRD-002 — Review Mode

Supply the task, approved scope, review target and available evidence. Inspect without editing, auto-fixing or running commands that write artifacts. Cite file and line or section, evidence, impact, severity and recommended correction so another person can verify the finding.

### CRD-003 — Review Scope

For repository changes, identify the reviewed revision and appropriate dev baseline (normally the merge base with dev). Trace acceptance criteria through the complete task diff across all commits, interactions between increments and affected dependencies. The latest commit or working tree alone is insufficient. For standalone read-only investigations, check the findings against the acceptance criteria and supporting evidence, including assumptions, limitations and unresolved questions. Assess correctness, scope, architecture, maintainability, security, data integrity, regressions and test coverage according to risk. Compare with [engineering standards](../engineering/README.md) and explicitly identify unverified paths.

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

Resolve and recheck all blocking findings, including Critical and High findings, before development PR creation. Blockers discovered later prevent merge until resolved and rechecked. Resolve other findings or explicitly defer them according to impact to related owner-managed backlog tasks. Record rationale and remaining risk. A deferral cannot waive a required gate.

For corrections after commit, obtain owner approval for the revised Commit Plan and explicit authorization for each corrective increment. Repeat implementation, verification, Human Review and owner commit. Reverify the cumulative task and have the independent reviewer reassess the findings and affected interactions against the updated cumulative diff before proceeding.

### CRD-006 — Human Review and Testing

Before each increment commit the owner reviews the diff and Implementation Walkthrough, performs relevant local manual checks and explicitly accepts the increment or requests corrections. Scale review depth to risk. Exercise affected user journeys and failure paths where applicable. Record results separately from automation.

An explicit owner correction request authorizes only the requested work within the current increment. Apply [IPE-007](implementation-workflow.md#ipe-007--plan-deviations) for material changes. Update tests, repeat affected verification and self-review, refresh the walkthrough and stop for repeated Human Review. The owner commits only after required corrections are verified and the owner explicitly accepts the result.

### CRD-007 — Definition of Done

Standalone read-only investigations follow [TLO-008](task-lifecycle.md#tlo-008--task-completion) for completion. For implementation tasks, use this shared checklist with task-specific acceptance criteria. Check the final integration item after merge.

- [ ] Approved scope and acceptance criteria verified, including relevant negative cases.
- [ ] Applicable design, engineering, security, data and documentation obligations met.
- [ ] Relevant tests updated and verification evidence reviewed against required gates.
- [ ] Each increment explicitly authorized, verified, self-reviewed, explained in a walkthrough, reviewed by the owner with applicable manual checks, corrected as required, accepted and committed by the owner.
- [ ] Cumulative task verification and independent read-only AI review completed before development PR creation, with blocking findings resolved and relevant corrections reassessed.
- [ ] Findings resolved or permissibly deferred, with residual risk recorded and no blockers.
- [ ] Required development PR checks passed for the reviewed revision and the owner approved integration.
- [ ] Owner merged into dev.

### CRD-008 — Incomplete Verification

Report each skipped, unavailable or failed check, reason, affected behavior and residual risk. Critical gaps and failed required gates block affected functionality or integration. Never count missing evidence as a pass.

The [PR workflow](../../.github/workflows/pr-checks.yml) installs dependencies, runs lint and [focused configuration tests](environment-configuration.md#focused-verification), and builds both workspaces. Apply [TIC-007 and TIC-008](../testing/test-infrastructure-and-ci.md) even when the workflow covers only part of the required verification. Record any authorized equivalent evidence and outstanding requirements explicitly.

### CRD-009 — Pull Request Description

Use the [PR template](agent-prompt-templates.md#pull-request-description) for development and release PRs. Scale detail to complexity and risk without a fixed line count. Redact sensitive data. Use these sections in order, omitting the last two individually when inapplicable.

1. **Summary** — Identify the task or release and explain what the PR delivers, why it matters and its material impact.
2. **Changes** — Group meaningful changes by outcome. Mention scope boundaries or decisions only when they affect the result.
3. **Verification** — Summarize actual automated and manual results, relevant visual evidence and independent review outcomes. Distinguish verified behavior from gaps under [CRD-008](#crd-008--incomplete-verification). For development PRs, include the dev baseline, reviewed revision, cumulative results, findings and their disposition, including reassessment and permitted deferrals where applicable. For releases, identify the candidate, extended check results, approval status and smoke checks, distinguishing planned checks from completed ones.
4. **Known limitations** — State material residual risks and constraints, including security, compatibility, migration, recovery and operational impact.
5. **Related documentation** — Link to relevant requirements, decisions or operational guidance.

Exclude owner instructions, action items, merge readiness checklists and reminders to complete mandatory GitHub checks. Do not repeat implementation walkthroughs, review handoffs, commit history or detailed architectural decisions.

### CRD-010 — Git Ownership

The owner performs all Git mutations, including branch creation and switching, staging, commits, pushes, PR creation and merges, and manually updates task records. Agents may inspect read-only and prepare requested text. Plan approval never transfers these operations. Follow [operational boundaries](../ai/operational-boundaries.md).

### CRD-011 — Task Completion Verification

Verify standalone read-only investigations under [TLO-008](task-lifecycle.md#tlo-008--task-completion). For implementation tasks, follow feature/fix → dev → main via PRs. After required checks and owner approval, merge the task branch into dev. The owner marks Done only when the entire checklist holds. Track deployment separately because several tasks may form one release.

### CRD-012 — Release Workflow

1. The owner opens a coherent dev → main release PR. Validate the exact candidate in isolation, including relevant extended suites, migration rehearsals, recovery readiness, smoke checks and stop conditions. Reverify changed revisions.
2. Require explicit owner release approval. Deploy after integration into main. Merge alone cannot authorize deployment. Hosted enforcement and triggers remain unverified.
3. Keep Production operations separately controlled. Authorized operators use reviewed migrations with separate Migration authority, synchronization disabled and compatibility across versions. Expand, backfill resumably, validate and switch before retiring old structures.
4. Check liveness, readiness and safe read-only application behavior without real external effects. Stop on failure and obtain human authorization for compatible rollback or forward repair. Plan database recovery separately from application rollback.

Before adopting a deployment binding for the separated startup model, inventory provider hooks and jobs that previously applied migrations during startup. Review and approve the exact deployment transition separately. Hold Runtime rollout until the authorized Migration operation and ownership, grants, history and compatibility checks succeed. Confirm that the Runtime deployment receives only Runtime database access and that a restart cannot select the Migration operation. See the [migration command and failure procedure](environment-configuration.md#apply-a-reviewed-migration) and [existing database transition](database-role-provisioning.md#transition-an-existing-database).

Apply [TIC-013](../testing/test-infrastructure-and-ci.md), [environment separation](../adr/ADR-013-environments.md), [deployment and migrations](../adr/ADR-014-releases.md) and [recovery](../adr/ADR-016-recovery.md) to protect live data.
