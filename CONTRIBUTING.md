# Contributing to Doshka

Start with the [repository map and setup](README.md) and the [daily development workflow](docs/development/README.md). Work from the npm workspace root. Keep code, technical documentation and commits in English.

## Prepare a task

The owner selects a coherent, independently verifiable task, checks prerequisites and records the objective, outcome, scope and primary acceptance criteria. Use the [Definition of Ready](docs/development/task-specifications.md) and [task templates](docs/development/task-templates.md). Record unresolved decisions and consult [product requirements](docs/product/README.md).

Standalone read-only investigations follow [TLO-008](docs/development/task-lifecycle.md#tlo-008--task-completion) for review and completion. The branch and integration steps below apply to repository changes.

The owner creates and switches to one short-lived branch from dev. Include the task ID where appropriate, for example `feature/DOS-101-issue-grouping` or `fix/DOS-102-view-preferences` (fictional). Open a fresh Codex session in that checkout and manually copy the task identifier and description into a [starting prompt](docs/development/agent-prompt-templates.md). The owner manages all task status changes and Git mutations. Agents must not directly access external task trackers.

## Plan and implement

Read [AGENTS.md](AGENTS.md) and applicable [Backend](webApi/AGENTS.md) and [Frontend](webClient/AGENTS.md) rules. The agent investigates read-only and proposes a [risk-based plan](docs/development/implementation-workflow.md). Include an ordered [Commit Plan](docs/development/implementation-workflow.md#ipe-005--implementation-increments). A small task may use one increment. Before any edit, even for documentation, the owner must explicitly approve the complete plan and authorize one named increment. The owner may give both decisions together for the first increment. Pause for changed requirements or significant deviations and obtain approval of a revised plan.

Follow [engineering standards](docs/engineering/README.md), [architecture](docs/architecture/README.md) and [accepted ADRs](docs/adr/README.md). Preserve authorization, workspace isolation and contracts. Keep unrelated improvements separate.

Use [operational safeguards](docs/ai/operational-boundaries.md). Plan approval grants no separate permissions for dependencies, migrations, destructive actions or external effects. Protect secrets, verify Local or disposable Test targets and keep Production outside routine work.

## Verify and review

Follow the [testing strategy](docs/testing/testing-strategy.md). Write failing tests first for critical logic and reproducible bugs. Include corresponding automated tests in the same increment. Check command side effects before running them. Verify the intermediate state, self-review and report evidence, failures, skipped checks and risks in the [Implementation Walkthrough](docs/development/implementation-workflow.md#ipe-010--implementation-report). Stop for Human Review.

The owner reviews each diff and walkthrough and performs relevant local manual checks. For explicitly requested corrections within the increment, repeat verification and self-review, update the walkthrough and return for Human Review. Only after explicit acceptance does the owner stage and commit the increment. Use one atomic [Conventional Commit](docs/engineering/code-quality-and-tooling.md#cqt-008--commit-conventions) per increment unless the owner explicitly approves an exception. A fictional example is `fix(views): preserve grouping after reload (DOS-102)`.

Each subsequent increment requires fresh owner authorization after the previous commit. Before starting, the agent uses read-only Git inspection to confirm the commit matches the accepted changes and the working tree is clean. Stop on discrepancies.

## Integrate and release

After all increments are committed, the implementing agent verifies the complete task. Every implementation task, including documentation changes, requires independent read-only AI review of the cumulative diff against the appropriate dev baseline before PR creation. Resolve and recheck blockers, including Critical and High findings. For post-commit corrections, obtain revised plan approval, authorize and review each corrective increment, then repeat cumulative verification and independent reassessment. Follow the [review rules and Definition of Done](docs/development/code-review-and-release.md) for permitted deferrals and verification gaps.

The owner pushes and opens a PR into dev. Use the [PR description format](docs/development/agent-prompt-templates.md) and inspect actual [CI results](.github/workflows/pr-checks.yml) against the [required gates](docs/testing/test-infrastructure-and-ci.md).

After required checks pass and the owner approves integration, the owner merges into dev and marks the task Done once the checklist is complete. For a coherent release the owner opens a dev → main PR. Verify the candidate, extended checks, migration safety and recovery readiness. Obtain explicit release approval and follow [controlled deployment](docs/adr/ADR-014-releases.md) and [recovery](docs/adr/ADR-016-recovery.md), including safe post-deployment smoke checks.
