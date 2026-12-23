# Developing Doshka

Use this sequence for one coherent task. The owner maintains the task specification and manually supplies it to Codex. [Repository instructions](../../AGENTS.md) govern agent actions, [product](../product/README.md) defines behavior and [architecture](../architecture/README.md) and [accepted ADRs](../adr/README.md) govern design. GitHub records revisions, reviews and CI evidence.

Standalone read-only investigations follow [TLO-008](task-lifecycle.md#tlo-008--task-completion) for completion. Keep the applicable preparation, context discovery, evidence and review steps. The branch, implementation and integration steps below apply to repository changes.

## Daily workflow

1. The owner selects and prepares a task using the [task templates](task-templates.md) and [Definition of Ready](task-specifications.md).
2. The owner creates a short-lived feature, fix or other appropriate branch from `dev`.
3. The owner switches to that branch.
4. The owner opens a fresh Codex session in the corresponding repository directory.
5. The owner supplies the task identifier and manually copies the task description into a [starting prompt](agent-prompt-templates.md).
6. The agent discovers instructions and [relevant context](../ai/context-guide.md).
7. The agent investigates read-only, proposes a risk-based implementation plan with an ordered [Commit Plan](implementation-workflow.md#ipe-005--implementation-increments) and stops for explicit owner approval. A small task may have one increment.

### Repeat for each increment

1. The owner explicitly authorizes one named increment. Plan approval alone grants no permission to edit. The owner may approve the plan and authorize the first increment together.
2. For each later increment, the owner must first accept and commit the previous increment before authorizing the next. The agent uses read-only Git inspection to confirm the commit matches the accepted changes and the working tree is clean. Stop on discrepancies.
3. The agent implements only the authorized increment with its corresponding automated tests, runs authorized checks and self-reviews the diff and intermediate state.
4. The agent provides an [Implementation Walkthrough](implementation-workflow.md#ipe-010--implementation-report) with verification evidence and gaps, then **stops for Human Review**.
5. The owner reviews the diff and walkthrough and performs relevant local manual checks. If the owner explicitly requests corrections, the agent makes only those within the increment, repeats verification and self-review, updates the walkthrough and stops for another review.
6. The owner explicitly accepts, stages and commits the increment. The agent waits for separate authorization before implementing another increment.

### Review and integrate the complete task

1. After all increments are committed, the implementing agent verifies the complete task against its acceptance criteria, including interactions across increments.
2. Every implementation task, including documentation-only work, requires [independent read-only AI review](code-review-and-release.md#crd-001--independent-ai-code-review) of the cumulative diff from the appropriate `dev` baseline to the reviewed revision.
3. Resolve and recheck all blocking findings before opening the development PR. Record permitted deferrals under [CRD-005](code-review-and-release.md#crd-005--review-resolution). For corrections, obtain approval of the revised Commit Plan, repeat the increment steps above, reverify the task and obtain independent reassessment.
4. The owner pushes the branch and opens a PR into `dev`.
5. Required development checks pass and the owner approves integration.
6. The owner merges into `dev` and updates the task status according to the [task lifecycle](task-lifecycle.md).

### Release a completed block

1. The owner prepares a release PR from `dev` to `main`.
2. Verify the release candidate, obtain explicit owner approval, integrate into `main`, deploy under controlled conditions and run safe smoke checks.

## Where to look

| Question | Canonical guide |
| --- | --- |
| How should work be split and tracked? | [Task lifecycle](task-lifecycle.md) · TLO |
| Is the issue ready for analysis? | [Task specifications](task-specifications.md) · TSD |
| What can the agent implement? | [Implementation workflow](implementation-workflow.md) · IPE |
| Can the work merge or ship? | [Review and release](code-review-and-release.md) · CRD |
| What should I paste? | [Issue templates](task-templates.md) and [Codex prompts and formats](agent-prompt-templates.md) |

The steps above are approved practice. The [PR workflow](../../.github/workflows/pr-checks.yml) installs, lints and builds both workspaces for development and release PRs. Both jobs run [focused configuration tests](environment-configuration.md#focused-verification). The Frontend build uses a synthetic Test API origin. The workflow excludes the HTTP suite. Compare actual evidence with the [required gates](../testing/test-infrastructure-and-ci.md). Hosted protections and deployment triggers remain unverified. Agents must not directly access external task trackers and all Git mutations belong to the owner.
