# AI development environment

Use this guide to route work, review agent decisions and check authorization before changes.

## Navigation

Start with [root instructions](../../AGENTS.md). Add [Backend](../../webApi/AGENTS.md) or [Frontend](../../webClient/AGENTS.md) instructions for each affected tree, plus any deeper applicable rules.

| Guide | Purpose |
| --- | --- |
| [Agent instructions](agent-instructions.md) | 12 AIA decisions on hierarchy, maintenance and fresh-session checks |
| [Context guide](context-guide.md) | 12 ACM decisions on task routing, discovery and handoff |
| [Operational boundaries](operational-boundaries.md) | 14 ASO decisions on approval, execution and reporting |

## Responsibilities

- The owner approves the complete plan, authorizes [one increment](../development/implementation-workflow.md#ipe-005--implementation-increments) at a time and reviews each walkthrough and diff. The owner requests corrections or explicitly accepts and commits the increment before authorizing another. Scope changes, significant decisions and restricted actions require separate approval. Humans retain release authority.
- The implementing agent investigates read-only, proposes an ordered Commit Plan and waits for plan approval and increment authorization. The agent implements and tests only that increment, verifies it, self-reviews, provides a walkthrough and stops for Human Review. Repeat verification and review after authorized corrections.
- After all increments are committed, the implementing agent verifies the complete task. The [independent reviewer](../development/code-review-and-release.md#crd-001--independent-ai-code-review) works read-only, compares the cumulative diff with the appropriate dev baseline and reassesses corrections. Every implementation task requires this review and resolution of blockers before development PR creation. Standalone investigations retain risk-based review.
- The owner manages task priorities, specifications and status, manually copies IDs and descriptions into Codex and performs all Git mutations. Agents must not directly access external task trackers.
- The repository defines [product behavior](../product/README.md), [architecture](../architecture/README.md), [accepted decisions](../adr/README.md), [engineering](../engineering/README.md) and [testing](../testing/README.md). Agent instructions govern how agents apply these sources.
- GitHub records source changes, PRs and CI results. Inspect executed jobs to assess coverage. Passing CI alone cannot establish compliance.

Follow the [development workflow](../development/README.md) and [task templates](../development/task-templates.md) without tracker integration or routine per-issue files. Use the [plan, review and completion formats](../development/agent-prompt-templates.md). Independent review is read-only. [Development completion and Production release](../development/code-review-and-release.md) are separate milestones. Recheck instructions, references and command effects after approved changes. The owner reviews fresh-session evidence before relying on this setup.
