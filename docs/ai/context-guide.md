# Context guide

[AI guide](README.md) · [Operational boundaries](operational-boundaries.md)

## Decisions

### ACM-001 — Context loading strategy

Start with permanent root and scoped instructions, then task context, applicable documentation and implementation evidence. Expand only as needed to keep relevant constraints visible.

### ACM-002 — Context routing

Use both tables below. Combining task type and domain catches cross-cutting technical requirements.

### ACM-003 — Task classification

Select the relevant rows from the seven task types. Combine them for mixed work so a bug fix involving infrastructure receives both reviews.

### ACM-004 — Repository exploration

Before implementation inspect branch, working tree, relevant sources, patterns, contracts, dependencies and tests. Verify script effects to avoid relying on outdated assumptions.

### ACM-005 — Requirement discovery

Trace [functional requirements](../product/functional-requirements.md) to [business rules](../product/business-rules.md), [domain invariants](../product/domain-model.md) and [permissions](../product/roles-and-permissions.md). Cite stable IDs when they clarify acceptance or test coverage.

### ACM-006 — Context expansion

Follow dependencies read-only within safety limits. New evidence may justify broader investigation but changing additional scope needs approval.

### ACM-007 — Task session scope

Keep one coherent task per session to prevent unrelated decisions leaking across tasks. Planning, implementation, review and corrections can stay together.

### ACM-008 — Working context persistence

Retain approved requirements, complex plans, important decisions and verification evidence in authorized task or repository documentation for later review. Avoid full transcripts.

### ACM-009 — Agent handoff

Use the compact handoff below for unfinished work so a new session can identify blockers and pending approvals.

### ACM-010 — Context freshness

On resumption recheck branch, status, prior edits, current documentation, contracts and approval scope. A summary can go stale.

### ACM-011 — Missing context

Check the [deferred register](../product/deferred-decisions.md) and accepted refinements. Separate resolved portions from open questions. Present options and obtain owner approval for significant decisions before implementation.

### ACM-012 — Context hygiene

Exclude secrets, unnecessary personal data, unsupported assumptions, duplicated documentation and obsolete temporary summaries to prevent disclosure and stale guidance.

## Task routing

Start with [general standards](../engineering/general-coding-standards.md) and select applicable [verification guidance](../testing/README.md).

| Task | Load and inspect |
| --- | --- |
| Feature | [Vision](../product/vision.md), [scope](../product/scope.md), relevant requirements, actor and target rules, acceptance examples and affected layers |
| Bug Fix | Expected behavior, safe reproduction evidence, failing path, contracts and regression tests |
| Refactoring | [Principles](../architecture/principles.md), module boundaries, public APIs, existing behavior and preservation checks |
| Architecture | [System](../architecture/system-architecture.md), [ADR register](../adr/README.md), [quality targets](../product/non-functional-requirements.md), alternatives and open decisions |
| Infrastructure | [Infrastructure design](../architecture/infrastructure-architecture.md), environment separation, recovery, actual scripts and operational authorization |
| Testing | [Strategy](../testing/testing-strategy.md), [Backend](../testing/backend-testing.md), [Frontend and E2E](../testing/frontend-and-e2e-testing.md), test isolation and evidence gaps |
| Documentation | Owning index, decision status, stable IDs, inbound links and examples against current evidence |

## Domain and technical routing

Use the product links in ACM-005 for IDs below. Follow linked records into applicable [architecture](../architecture/README.md) and [engineering](../engineering/README.md) guides.

| Area | Starting points |
| --- | --- |
| Identity and authentication | FR-IAM-001, FR-IAM-003, BR-AUTH-002, [identity](../adr/ADR-006-identity.md), DD-001 |
| Sessions | FR-IAM-007, [sessions](../adr/ADR-007-sessions.md), DD-002 and live access checks |
| Workspace and memberships | FR-WS-002, FR-MEM-001, [membership](../adr/ADR-005-membership.md), actor and membership status |
| Authorization and RLS | [Security](../architecture/security-architecture.md) ARLS-001 and ARLS-002, [isolation](../adr/ADR-004-workspace-isolation.md), [transaction propagation](../engineering/backend-engineering-standards.md) BES-008 |
| Projects | FR-PRJ-008, BR-PRJ-005, BR-PRJ-006, [lifecycle](../adr/ADR-010-lifecycle.md) |
| Issues and sub-issues | FR-ISS-012, FR-ISS-013, ISS-005, BR-ISS-003, [identifiers](../adr/ADR-008-issue-identifiers.md) |
| Workflows and labels | FR-CFG-002, FR-CFG-008, BR-CFG-007, [workflows](../adr/ADR-009-workflows.md) |
| Personal Space | FR-PS-002, FR-PS-006, BR-PS-008, [authorized views](../adr/ADR-011-issue-views.md) |
| Views and preferences | FR-VW-001, FR-VW-002, FR-VW-007, VW-005, [Frontend](../architecture/frontend-architecture.md), [state](../adr/ADR-003-frontend-state.md) |
| API changes | [API](../architecture/api-architecture.md), [REST](../adr/ADR-012-rest-contract.md), transport DTOs, generated clients and compatibility |
| Database migrations | [Data](../architecture/data-architecture.md), [TIC-001 and TIC-010](../testing/test-infrastructure-and-ci.md), schema history and recovery |
| CI and deployment | [PR checks](../../.github/workflows/pr-checks.yml), [environments](../adr/ADR-013-environments.md), [releases](../adr/ADR-014-releases.md), [recovery](../adr/ADR-016-recovery.md) |

## Examples and handoff

For a manually supplied task ID and description, extract acceptance criteria and compare with approved behavior. Escalate conflicts. The owner manually supplies task descriptions to Codex and maintains priority and status. Agents must not directly access external task trackers. Follow the [specification guide](../development/task-specifications.md) and use the [plan and handoff formats](../development/agent-prompt-templates.md) without creating routine per-issue files.

For archive work read both scoped instructions, then FR-ISS-015, ISS-013, BR-ISS-002 and BR-PRJ-006. Check permissions and lifecycle before tracing API, persistence, cache and tests. Propose a plan and wait.

For a preferences bug start with Frontend instructions and FR-VW-007. Inspect query scope and personal settings. If a server contract might explain the symptom, inspect Backend guidance and contract evidence before proposing any scope change.

Example handoff for a hypothetical investigation:

> Goal — investigate lost view preferences. State — analysis only, no approved edits. Files — webClient/AGENTS.md and product requirements reviewed, none changed. Decision — preserve personal preferences under FR-VW-007. Checks — documentation only. Blocker — persistence contract unverified. Next — recheck branch and diffs, trace the contract and present a plan.
