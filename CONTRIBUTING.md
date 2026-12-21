# Contributing to Doshka

Start with the [repository map and setup](README.md) and the [daily development workflow](docs/development/README.md). Work from the npm workspace root. Keep code, technical documentation and commits in English.

## Prepare a task

The owner selects a coherent, independently verifiable task, checks prerequisites and records the objective, outcome, scope and primary acceptance criteria. Use the [Definition of Ready](docs/development/task-specifications.md) and [task templates](docs/development/task-templates.md). Record unresolved decisions and consult [product requirements](docs/product/README.md).

Standalone read-only investigations follow [TLO-008](docs/development/task-lifecycle.md#tlo-008--task-completion) for review and completion. The branch and integration steps below apply to repository changes.

The owner creates and switches to one short-lived branch from dev. Include the task ID where appropriate, for example `feature/DOS-101-issue-grouping` or `fix/DOS-102-view-preferences` (fictional). Open a fresh Codex session in that checkout and manually copy the task identifier and description into a [starting prompt](docs/development/agent-prompt-templates.md). The owner manages all task status changes and Git mutations. Agents must not directly access external task trackers.

## Plan and implement

Read [AGENTS.md](AGENTS.md) and applicable [Backend](webApi/AGENTS.md) and [Frontend](webClient/AGENTS.md) rules. The agent investigates read-only and proposes a [risk-based plan](docs/development/implementation-workflow.md). Wait for explicit owner approval before any edit, even for documentation. Pause for changed requirements or significant deviations and obtain approval of a revised plan.

Follow [engineering standards](docs/engineering/README.md), [architecture](docs/architecture/README.md) and [accepted ADRs](docs/adr/README.md). Preserve authorization, workspace isolation and contracts. Keep unrelated improvements separate.

Use [operational safeguards](docs/ai/operational-boundaries.md). Plan approval grants no separate permissions for dependencies, migrations, destructive actions or external effects. Protect secrets, verify Local or disposable Test targets and keep Production outside routine work.

## Verify and review

Follow the [testing strategy](docs/testing/testing-strategy.md). Write failing tests first for critical logic and reproducible bugs. Update tests with behavior changes. Check command side effects before running them. Report acceptance evidence, failures, skipped checks and remaining risks after self-review.

The owner reviews every task and performs relevant manual local checks. Obtain independent read-only AI review for complex or high-risk changes. Resolve Critical and High findings before merge. Follow the [review rules and Definition of Done](docs/development/code-review-and-release.md) for remaining findings and verification gaps.

## Integrate and release

The owner stages reviewed changes, creates atomic [Conventional Commits](docs/engineering/code-quality-and-tooling.md), pushes and opens a PR into dev. A fictional example is `fix(views): preserve grouping after reload (DOS-102)`. Use the [PR description format](docs/development/agent-prompt-templates.md) and inspect actual [CI results](.github/workflows/pr-checks.yml) against the [required gates](docs/testing/test-infrastructure-and-ci.md).

After required checks pass and the owner approves integration, the owner merges into dev and marks the task Done once the checklist is complete. For a coherent release the owner opens a dev → main PR. Verify the candidate, extended checks, migration safety and recovery readiness. Obtain explicit release approval and follow [controlled deployment](docs/adr/ADR-014-releases.md) and [recovery](docs/adr/ADR-016-recovery.md), including safe post-deployment smoke checks.
