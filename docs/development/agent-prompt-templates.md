# Agent prompt templates

[Daily workflow](README.md) · [Implementation](implementation-workflow.md) · [Review and release](code-review-and-release.md)

Replace brackets and paste one prompt into Codex. The owner manually supplies the task identifier and description and performs all Git mutations. Use sanitized evidence. Repository instructions and separate operational permissions apply throughout.

## Daily prompts

### 1. Start a task

~~~text
Task identifier: [ID]
Task description:
[Description, scope, acceptance criteria and references]
Discover applicable instructions and context. Investigate read-only, propose a plan and stop for my explicit approval.
~~~

### 2. Investigate read-only

~~~text
Investigate [question] read-only. Trace relevant requirements, code and tests. Report evidence, uncertainties and options. Make no changes.
~~~

### 3. Refine a plan

~~~text
Revise [plan] for [feedback]. Show changed assumptions, trade-offs, scope and checks. Wait for approval.
~~~

### 4. Approve implementation

~~~text
I explicitly approve [plan/version] for [scope]. Implement it and run authorized checks. Stop for significant deviations. This grants no separate operational permissions. Leave all Git mutations and task management to me.
~~~

### 5. Address verification failures

~~~text
Investigate [failure and evidence]. Fix only causes covered by [approved plan] and rerun authorized checks. Report unrelated failures and pause for any needed new approval.
~~~

### 6. Independent read-only review

~~~text
Independently review [target] against [task, approved scope and evidence]. Stay read-only. Prioritize risks and report findings with severity, location, evidence, impact and recommended correction. Identify verification gaps.
~~~

### 7. Assess review findings

~~~text
Assess [findings] against the requirements and evidence. Explain which hold. Correct only items covered by [approved plan] and verify them. Propose a plan and wait for approval for any other edits.
~~~

### 8. Final verification

~~~text
Self-review [approved change], complete authorized verification and report acceptance evidence, omissions, blockers, residual risk and Git state.
~~~

### 9. Resume in a fresh session

~~~text
Resume [task] using this handoff:
[Summary and manually supplied specification]
Recheck instructions, branch, changes, evidence and approval scope. Continue only confirmed approved work. Pause for conflicts or missing decisions.
~~~

### 10. Draft a PR description

~~~text
Using [task, supplied diff and evidence], draft a [development/release] PR description. Return text only. Perform no Git or GitHub operations.
~~~

## Reusable formats

### Small plan

~~~text
Objective and requirements:
Current behavior → proposed edit, files and steps:
Checks, risks and approval needed:
~~~

### Standard plan

~~~text
Objective, requirements and exclusions:
Current evidence and affected files/contracts:
Proposed changes and ordered steps:
Tests and acceptance evidence:
Risks, questions and approvals:
~~~

### Complex plan

~~~text
Objective, scope, requirements and constraints:
Current state, gaps, dependencies and affected paths:
Options, trade-offs and recommended change:
Increments, tests and checkpoints:
Risks, recovery and stop conditions:
Owner decisions, plan approval and separate permissions:
~~~

### Implementation report

~~~text
Approved scope, files, changes and decisions:
Criteria verified, tests changed, commands and results (local / CI):
Skipped or unavailable checks, reasons, impact and failures:
Self-review, residual risks, blockers and Git state:
~~~

### Review finding

~~~text
[Severity] [Confirmed defect / potential risk / optional improvement] — [title]
Location and evidence:
Impact and recommended correction:
Verification or follow-up:
~~~

### Handoff summary

~~~text
Task, objective and specification:
Approved plan, limits and pending permissions:
Branch, files, existing work and progress:
Decisions, checks, results and gaps:
Blockers and next step:
~~~

### Pull Request description

~~~markdown
## [Task ID or release references] — [summary]
- Scope and exclusions:
- Important decisions:
- Verification results, manual checks and relevant visuals:
- Skipped checks, failures and impact:
- Migration impact and recovery:
- Residual risks and follow-up:
- For releases: candidate, extended checks, approval status and smoke plan
~~~
