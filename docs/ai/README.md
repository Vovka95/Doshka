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

- The owner approves implementation plans, scope changes, significant decisions and restricted actions separately. Humans retain release authority.
- The agent investigates, proposes a plan, waits for explicit approval, implements within scope and reports evidence.
- The external issue tracker owns priority, backlog, descriptions, acceptance criteria and status. Supply IDs and descriptions manually in prompts. Tracker changes require explicit authorization.
- The repository defines [product behavior](../product/README.md), [architecture](../architecture/README.md), [accepted decisions](../adr/README.md), [engineering](../engineering/README.md) and [testing](../testing/README.md). Agent instructions govern how agents apply these sources.
- GitHub records source changes, PRs and CI results. Inspect executed jobs to assess coverage. Passing CI alone cannot establish compliance.

No tracker integration or per-issue Markdown file is required. Detailed lifecycle procedures and task templates belong to Phase 7. Recheck instructions, references and command effects after approved changes. The owner reviews fresh-session evidence before relying on this setup.
