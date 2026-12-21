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
7. The agent investigates read-only and proposes an [implementation plan](implementation-workflow.md).
8. The agent waits for explicit owner approval before any edit.
9. The agent implements only the approved scope and performs authorized checks.
10. The agent reviews the diff and reports verification evidence and gaps.
11. The owner reviews the changes and performs relevant manual local testing.
12. Obtain independent read-only AI review for complex or high-risk work. Use it elsewhere when helpful.
13. Resolve findings or record allowed deferrals under the [review rules](code-review-and-release.md). Recheck corrections.
14. The owner stages, commits and pushes the branch.
15. The owner opens a PR into `dev`.
16. Required development checks pass and the owner approves integration.
17. The owner merges into `dev` and updates the task status according to the [task lifecycle](task-lifecycle.md).
18. For a coherent completed block the owner prepares a release PR from `dev` to `main`.
19. Verify the release candidate, obtain explicit owner approval, integrate into `main`, deploy under controlled conditions and run safe smoke checks.

## Where to look

| Question | Canonical guide |
| --- | --- |
| How should work be split and tracked? | [Task lifecycle](task-lifecycle.md) · TLO |
| Is the issue ready for analysis? | [Task specifications](task-specifications.md) · TSD |
| What can the agent implement? | [Implementation workflow](implementation-workflow.md) · IPE |
| Can the work merge or ship? | [Review and release](code-review-and-release.md) · CRD |
| What should I paste? | [Issue templates](task-templates.md) and [Codex prompts and formats](agent-prompt-templates.md) |

The steps above are approved practice. The [PR workflow](../../.github/workflows/pr-checks.yml) installs, lints and builds both workspaces for development and release PRs. Test steps are commented out. Compare actual evidence with the [required gates](../testing/test-infrastructure-and-ci.md). Hosted protections and deployment triggers remain unverified. Agents must not directly access external task trackers and all Git mutations belong to the owner.
