# Agent prompt templates

[Daily workflow](README.md) · [Implementation](implementation-workflow.md) · [Review and release](code-review-and-release.md)

Replace brackets and paste one prompt into Codex. The owner manually supplies the task identifier and description and performs all Git mutations. Use sanitized evidence. Repository instructions and separate operational permissions apply throughout.

Apply the [reporting guidance](../../AGENTS.md#completion) to all prompts. Use the formats as coverage checklists. Group related fields and cite shared rules instead of repeating them.

## Daily prompts

### 1. Start a task

~~~text
Task identifier: [ID]
Task description:
[Description, scope, acceptance criteria and references]
Discover applicable instructions and context. Investigate read-only, propose a complete implementation plan with an ordered Commit Plan and stop for approval. Do not edit.
~~~

### 2. Investigate read-only

~~~text
Investigate [question] read-only. Trace relevant requirements, code and tests. Lead with findings and decisions needed, then give supporting evidence, uncertainties and options. Make no changes.
~~~

### 3. Refine a plan

~~~text
Revise [plan] for [feedback]. Show changed assumptions, trade-offs, increment sequence, scope and checks. Stop for revised plan approval and separate increment authorization.
~~~

### 4. Approve a plan or authorize one increment

Choose one block. For later increments, confirm the previous acceptance and commit before granting authorization.

~~~text
I approve [plan/version] including its Commit Plan. No edits are authorized.
~~~

~~~text
I approve [plan/version] and authorize Increment 1 only. Include corresponding tests, run authorized checks, self-review and provide the Implementation Walkthrough. Stop for Human Review.
~~~

~~~text
I accepted and committed Increment [previous ID] as [revision]. Under approved [plan/version], I authorize Increment [next ID] only. Use read-only Git inspection to verify the preceding commit matches the accepted changes and the working tree is clean. Stop on discrepancies. Include corresponding tests, run authorized checks, self-review and provide the Implementation Walkthrough. Stop for Human Review.
~~~

### 5. Address verification failures

~~~text
Investigate [failure and evidence] read-only. Explain the cause, affected increment and proposed correction. Report unrelated failures separately. Wait for explicit correction authorization.
~~~

### 6. Independent read-only review

~~~text
Independently review [review handoff] read-only. For implementation, inspect the complete task diff from [dev baseline] to [reviewed revision] across all increments and dependencies. Reassess prior findings and relevant corrections. For standalone investigations assess the report and evidence.

Lead with your final readiness recommendation and rationale. Prioritize blockers, findings by severity and verification gaps. Give each finding's location, evidence, impact and recommended correction. Summarize successful checks together. Identify failed and skipped checks, reasons and residual risks.
~~~

### 7. Assess findings or authorize corrections

~~~text
Assess [findings] read-only against requirements and evidence. For work after commit, propose a revised Commit Plan with corrective increments. Wait for approval and authorization.
~~~

Use this correction request only before the current increment is committed.

~~~text
I authorize [specific corrections] only within uncommitted Increment [ID]. Stop for material plan changes. Update tests, rerun affected checks, self-review, refresh the walkthrough and stop for repeated Human Review.
~~~

### 8. Final verification

~~~text
After all increments are committed, self-review the cumulative change against [task and acceptance criteria]. Verify interactions across increments with authorized checks. Lead with blockers, failures, omissions and residual risk. Summarize successful checks with evidence and report Git state. Stop for mandatory independent read-only review before development PR creation. No corrections are authorized.
~~~

### 9. Resume in a fresh session

~~~text
Resume [task] using this handoff:
[Summary and manually supplied specification]
Recheck instructions, branch, commits, working changes, evidence and current authorization. The handoff grants no permission. Resume only explicitly authorized unfinished work. Stop for conflicts, unclear approval or pending review. Before a subsequent increment verify prior owner acceptance, matching commit, clean tree and explicit next authorization.
~~~

### 10. Draft a PR description

~~~text
Using [task, supplied diff and evidence], draft a [development/release] PR description following CRD-009 and the Pull Request description template below. Return text only. Perform no Git or GitHub operations.
~~~

## Reusable formats

### Commit Plan

Include this block in every plan below. Start with the overview, then repeat the specification for each increment under [IPE-005](implementation-workflow.md#ipe-005--implementation-increments). A small plan may use one concise entry.

~~~text
Commit Plan — ordered overview of all commits:
Increment [ID] — objective:
Scope and exclusions:
Dependencies and expected files:
Corresponding tests and verification criteria:
Expected intermediate state and any approved limitations, impact, risk and resolution:
Proposed Conventional Commit message:
~~~

### Small plan

~~~text
Objective and requirements:
Current behavior → proposed edit, files and steps:
Commit Plan, risks and approvals needed:
~~~

### Standard plan

~~~text
Objective, requirements and exclusions:
Current evidence and affected files/contracts:
Proposed changes and Commit Plan:
Tests and acceptance evidence:
Risks, questions and approvals:
~~~

### Complex plan

~~~text
Objective, scope, requirements and constraints:
Current state, gaps, dependencies and affected paths:
Options, trade-offs and recommended change:
Commit Plan and checkpoints:
Risks, recovery and stop conditions:
Owner decisions, plan approval and separate permissions:
~~~

### Implementation Walkthrough

Use [IPE-010](implementation-workflow.md#ipe-010--implementation-report) after each increment and correction. Focus on changes, reasoning and verification. Record only observed milestones.

~~~text
1. Increment ID, objective and approved scope:
2. Files and changes:
3. Reasons and decisions:
4. Architecture and responsibilities:
5. Dependencies and data flow where applicable:
6. Recommended reading order and what to inspect:
7. Criteria verified, tests changed, commands and actual results (local / CI):
   Failures, skipped checks, reasons, impact and remaining risks:
8. Manual prerequisites, steps and expected results:
9. Deviations, blockers and unresolved issues:
10. Self-review, intermediate consistency, Git state, proposed commit and pending gates:
11. Commit Plan progress by increment:
    Implementation completed / verification completed / awaiting Human Review /
    owner accepted / owner committed [revision] / next increment authorization pending
~~~

### Review finding

~~~text
[Severity] [Confirmed defect / potential risk / optional improvement] — [title]
Location and evidence:
Impact, blocking status and recommended correction:
Verification or follow-up:
~~~

### Handoff summary

~~~text
Task, objective and specification:
Approved plan/version and Commit Plan, limits and pending permissions:
Accepted increments and owner commits, current increment and explicit authorization:
Review status, requested corrections and remaining unauthorized increments:
Branch, files, existing work and progress:
Decisions, checks, results and gaps:
Blockers and next step:
~~~

### Independent review handoff

Pair with prompt 6. Include enough context to review without chat history. Reference [review rules](code-review-and-release.md) and other standing guidance by section. For standalone investigations identify the report and supporting sources in place of Git revisions.

~~~text
Task, acceptance criteria, approved scope and exclusions:
Task-specific decisions, constraints and approved deviations:
Commit Plan, completed commits (SHAs) and affected paths:
Exact dev baseline SHA and target SHA for the cumulative diff:
Verification commands and actual results (local / CI), grouped successes:
Failures, skipped checks, reasons, verification gaps and material risks:
Prior findings, corrections to reassess, blockers and open decisions:
~~~

### Pull Request description

Follow [CRD-009](code-review-and-release.md#crd-009--pull-request-description) for required evidence and when to omit optional sections.

~~~markdown
## Summary

[Task or release reference, outcome and material impact.]

## Changes

- [Meaningful change.]

## Verification

- [Actual check results and independent review outcome.]
- [Unverified behavior, failed or skipped checks and impact, if applicable.]

## Known limitations

- [Material limitation or residual risk.]

## Related documentation

- [Relevant document](URL)
~~~
