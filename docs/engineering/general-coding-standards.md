# General Coding Standards

[Engineering guide](README.md) · Approved target standards

Apply these rules across both workspaces. Use the [glossary](../product/glossary.md) and [architecture principles](../architecture/principles.md) during review.

## GCS-001 — Clean Code Approach

Use pragmatic Clean Code, SOLID, KISS, YAGNI, and DRY principles without dogmatism or unnecessary abstraction.

Prefer the simplest design that keeps policy independently understandable. Two similar checks with different business owners can evolve separately. Merging them too early couples unrelated changes.

## GCS-002 — TypeScript Strictness

Use strict TypeScript. Prefer `unknown` and proper narrowing for unknown data. Allow `any` only as a documented and justified exception.

Treat external payloads and caught exceptions as unknown until a schema or guard establishes their shape. If a library forces an unsafe adapter, isolate it and record why narrowing cannot replace it.

## GCS-003 — Type Declarations

Use explicit types for public contracts and important boundaries. Prefer inference for obvious local values.

Declare operation inputs, outputs and cross-module types so implementation changes cannot silently alter callers’ contracts. Let TypeScript infer a local filtered list.

## GCS-004 — Type Assertions

Use type assertions only when justified and relevant invariants have been verified. Do not use assertions to conceal type-safety problems.

Assertions perform no runtime validation. Check the value first and explain any remaining fact the compiler cannot prove. A missing Membership needs explicit handling.

## GCS-005 — Naming

Use meaningful English names and approved domain terminology.

Name implementation and test artifacts by domain and responsibility. Keep task tracker identifiers out of namespaces, variables, configuration keys, script names, fixtures, database identities and diagnostics.

Distinguish a User from a Membership and an Issue ID from its display identifier. Ambiguous names such as `key` can lead to lookups in the wrong scope.

## GCS-006 — Function Responsibilities

Functions should have one coherent logical responsibility and predictable behavior. Avoid universal arbitrary function-length limits.

Keep the sequence of an atomic operation visible. Extract a policy check when it has its own inputs and reasons to change. Splitting by line count can obscure ordering.

## GCS-007 — Abstractions and Reuse

Introduce abstractions when a shared responsibility or genuine reuse requirement exists. Avoid speculative generalization.

Compare the reasons two callers change before sharing code. Extract a common formatting rule when both need the same behavior. Skip options for hypothetical callers.

## GCS-008 — Comments and Documentation

Document rationale, non-obvious invariants, constraints, and important contracts. Avoid comments that merely restate the code.

Link subtle constraints to their source. For example, cite [BR-WS-004](../product/business-rules.md) when explaining why removal preserves authorship. Keep explanations current with behavior.

In technical documentation, state prerequisites, dependencies, limitations and expected behavior directly. Identify pending verification and tie completed verification claims to evidence. Preserve stable repository decision and requirement IDs and retain original historical or audit references where needed for traceability. Use task tracker identifiers for work tracking under the [task lifecycle](../development/task-lifecycle.md).

## GCS-009 — Error Handling

Handle expected errors explicitly through predictable contracts. Do not silently swallow or conceal failures.

Distinguish an empty authorized result from a failed read so callers can respond correctly. Translate known failures at boundaries and propagate unexpected ones for sanitized handling.

## GCS-010 — Dependencies

Prefer existing capabilities before introducing dependencies. New dependencies require justification and evaluation.

Check the platform and installed packages first. Record the gap, compatibility, maintenance, licensing, security and runtime or bundle cost so reviewers can judge ongoing ownership.

## GCS-011 — Code Change Scope

Produce the smallest coherent change that satisfies the task. Unrelated refactoring belongs in separate tasks.

Include the contracts and checks needed for the behavior to work together. Keep incidental renames and formatting churn separate so reviewers can identify regressions.

## GCS-012 — Technical Debt

Document justified exceptions and use the [owner-managed technical debt workflow](../development/task-lifecycle.md#tlo-009--technical-debt-tracking) for backlog traceability.

Record the affected scope, risk, rationale, compensating measures and a removal condition in the technical guidance. A debt entry cannot waive authorization or required gates.

## Illustrative TypeScript boundary

Assume a parsed JSON value. This fragment checks one property only. Full request validation and authorization still apply.

```ts
// Avoid — an assertion accepts malformed values at runtime.
const unsafeTitle = (payload as { title: string }).title

// Prefer — callers can handle a missing or malformed field explicitly.
function readTitle(value: unknown): string | undefined {
    if (typeof value === 'object' && value !== null && 'title' in value) {
        return typeof value.title === 'string' ? value.title : undefined
    }
    return undefined
}
```
