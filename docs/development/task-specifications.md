# Task specifications

[Development guide](README.md) · [Task templates](task-templates.md) · [Planning](implementation-workflow.md)

### TSD-001 — Specification Detail

Scale detail to uncertainty, complexity and risk. A wording fix may need a sentence and a check. An access change needs actors, affected resources, denied cases and data boundaries to prevent ambiguity.

### TSD-002 — Task Templates

Choose a [Feature, Bug Fix, Refactoring, Architecture, Infrastructure, Testing or Documentation template](task-templates.md). Omit irrelevant fields to keep the outcome visible.

### TSD-003 — Acceptance Criteria

Write independently verifiable outcomes. State the starting conditions, action and observable result. Include relevant negative cases, such as verifying that another workspace's records remain inaccessible. Technical changes may specify an invariant or reproducible check.

### TSD-004 — Implementation Details

Record requirements and significant constraints, including contracts that must remain compatible. Let the agent propose implementation steps after investigation so the solution reflects current evidence.

### TSD-005 — Requirement References

Link applicable [requirements](../product/functional-requirements.md), [ADRs](../adr/README.md), audit findings and design references. The agent follows [context routing](../ai/context-guide.md) to discover additional rules and tests even when the issue omits them.

### TSD-006 — Out of Scope

List meaningful inclusions and exclusions. For cross-stack work identify affected surfaces and contract boundaries to prevent a small change from expanding into a redesign.

### TSD-007 — Definition of Ready

Before moving to Ready, confirm the owner and agent can identify the following from the supplied context.

- [ ] Objective or problem.
- [ ] Expected user or technical outcome.
- [ ] Scope and important exclusions.
- [ ] Primary acceptance criteria.

Ready permits analysis and planning. Technical details can be settled during planning. Every edit still requires an explicitly approved plan.

### TSD-008 — Open Questions

Record known uncertainties. The agent checks [deferred decisions](../product/deferred-decisions.md), discovers gaps and presents consequential options. Resolve blockers before implementation to avoid silently choosing product or security policy.

### TSD-009 — Task Specification Changes

Stop affected work when requirements or scope must change. Explain impact and obtain owner approval. The owner updates the task specification, the agent revises the plan and waits for explicit approval of the revision before continuing. This keeps the specification and authorized work aligned.

### TSD-010 — Specification Storage

The owner maintains the primary specification in the task record and manually copies the task identifier and description, including acceptance criteria and relevant references, into a fresh [Codex prompt](agent-prompt-templates.md). Supply later changes manually too. The agent must not directly access external task trackers. Keep durable requirements, approved decisions and justified complex plans in authorized repository documentation. Avoid maintaining a duplicate Markdown issue for every task.
