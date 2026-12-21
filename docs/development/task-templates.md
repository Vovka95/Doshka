# Task templates

[Specifications and readiness](task-specifications.md) · [Codex prompts](agent-prompt-templates.md)

Copy one block into your task description. Keep only useful fields and add negative criteria where risk warrants them. All example IDs and scenarios below are fictional. Suggested approaches are proposals, with no claim of an existing defect, approval or implementation.

## Feature

~~~markdown
Goal and user:
Required behavior and permissions:
Acceptance criteria (success and denied cases):
Scope / exclusions:
Dependencies, references, risks and open questions:
~~~

**DOS-101** — Group workspace issues by status. Verify each visible issue appears under its workspace status and inaccessible issues stay hidden. Exclude Personal Space.

## Bug Fix

~~~markdown
Problem and environment:
Steps to reproduce:
Actual / expected behavior:
Scope and exclusions:
Acceptance and regression verification:
Evidence, dependencies, risks and questions:
~~~

**DOS-102** — In a local browser, choose a personal grouping and reload. Suppose it resets. Expect the saved choice to persist without changing another user's view. Add a failing regression case first.

## Refactoring

~~~markdown
Current state and impact:
Target state:
Behavior and public contracts to preserve:
Architectural constraints and exclusions:
Acceptance and preservation checks:
Dependencies, references, risks and questions:
~~~

**DOS-103** — Propose extracting duplicated authentication validation. Preserve response shapes and error behavior. Verify valid and rejected requests against the same contract.

## Architecture

~~~markdown
Decision needed and affected requirements:
Scope and constraints:
Alternatives and trade-offs:
Dependencies, risks and open questions:
Acceptance evidence and approvals needed:
~~~

**DOS-104** — Compare a module API with direct persistence access against [Backend modularity](../adr/ADR-002-backend-modularity.md). Record boundary violations and obtain owner approval before changing any design.

## Infrastructure

~~~markdown
Objective, environment and target:
Operational impact and exclusions:
Safety checks, permissions and stop conditions:
Rollback and recovery:
Acceptance and verification:
Dependencies, references, risks and questions:
~~~

**DOS-105** — Propose disposable Test database provisioning. Verify ambiguous targets fail closed. Limit cleanup to the verified disposable instance under separate authorization.

## Testing

~~~markdown
Coverage gap and requirement:
Scenarios, level and expected results:
Isolation, fixtures and exclusions:
Acceptance evidence:
Dependencies, references, risks and questions:
~~~

**DOS-106** — Propose integration coverage for [workspace isolation](../adr/ADR-004-workspace-isolation.md). Verify authorized access and cross-workspace denial using isolated fixtures.

## Documentation

~~~markdown
Audience and problem:
Authoritative sources:
Documents in scope / exclusions:
Acceptance and consistency checks:
Dependencies, risks and questions:
~~~

**DOS-107** — Reconcile README commands with workspace scripts. Confirm each command exists and identify source-writing commands. Exclude script changes.
