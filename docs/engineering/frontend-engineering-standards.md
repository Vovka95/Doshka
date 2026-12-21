# Frontend Engineering Standards

[Engineering guide](README.md) · Approved target standards

Apply [ADR-003](../adr/ADR-003-frontend-state.md) and the [Frontend architecture](../architecture/frontend-architecture.md), especially FA-006–011. Use the [permission matrix](../product/roles-and-permissions.md) for action visibility.

## FES-001 — Component Structure

Use function components, typed props, and responsibility-based decomposition without arbitrary component-length limits.

Give a component a clear rendering or interaction responsibility. Separate an Issue editor from page orchestration when its props express a useful boundary. Keep tightly related markup together.

## FES-002 — State and Derived Values

Keep state minimal. Compute derived values without duplicating them in state.

Derive visible rows from the authorized query result and active filters during render. Storing a second list permits stale rows after a refetch. Use server totals for paginated results.

## FES-003 — Effects and Lifecycle

Use effects for synchronization with external systems, with correct dependencies and cleanup. Avoid unnecessary effects and suppression of dependency problems.

Subscribe and unsubscribe to browser events in the same effect. Include reactive inputs so subscriptions follow scope changes. Trigger submissions in event handlers to avoid accidental repeats.

## FES-004 — Custom Hooks

Extract custom hooks for coherent stateful logic, genuine reuse, or meaningful component simplification.

Extract a hook when it can own a lifecycle or interaction such as editor dirty-state handling. Leave pure formatting in ordinary functions so it works outside React.

## FES-005 — TanStack Query Conventions

Use scope-aware query key factories, controlled invalidation, predictable mutation handling, and cache reconciliation. Respect account and Workspace access boundaries.

Include identity, authorized scope and result-changing inputs. Reconcile affected details, lists and Personal Space aggregates after writes. On access loss retire the old scope, cancel work and remove affected private data. Reject late results before acceptance and guard retries, rollback and callbacks so obsolete data cannot return.

## FES-006 — API Types and UI Models

Use generated API contracts as transport types. Introduce separate UI models and mapping only when justified.

Consume generated OpenAPI types in adapters per [ADR-012](../adr/ADR-012-rest-contract.md). Map when a view combines responses or needs display-specific values. Parallel handwritten DTOs can drift from the wire contract.

## FES-007 — Zustand Conventions

Use focused stores and targeted selectors. Do not duplicate server state or unnecessarily promote local UI state into global stores.

Keep a single dialog’s open state local. For shared client preferences subscribe only to the relevant field. Read grants and Issues from Query so invalidation has one owner.

## FES-008 — Form Implementation

Use typed React Hook Form and Zod for non-trivial forms, explicit default values, field errors, and predictable submission handling without duplicated state.

Initialize typed defaults and validate with a schema. Map server field errors to controls and surface general failures. Guard duplicate submissions and preserve edits on failure so users can recover safely.

## FES-009 — Async UI States

Explicitly handle loading, empty, error, forbidden, and offline states according to the user scenario.

Show pending feedback before the first result and empty guidance only after success. Offer safe read retries on errors. Hide restricted content on denial. Explain offline or uncertain write outcomes and reconcile before retrying to avoid duplicates.

## FES-010 — Performance and Memoization

Apply memoization and other optimizations when justified or supported by measurements. Use stable list keys and avoid unnecessary subscriptions.

Key Issue rows by immutable identity to preserve focus and edits across sorting. Profile slow renders before caching computations. Subscribe close to consumers to limit rerenders.

## FES-011 — Styling and UI Composition

Use reusable UI primitives, shared design tokens, variants, and consistent Tailwind conventions without excessive abstractions.

Compose existing controls and token-based Tailwind utilities. Express recurring differences as variants so interaction states stay consistent. Keep one-off layout decisions near their use.

## FES-012 — Accessibility

Treat accessibility as part of each feature implementation. Use semantic HTML, keyboard navigation, focus management, accessible labels, and WCAG 2.2 AA as the MVP target.

Use native buttons, associate labels and errors, verify keyboard order and visible focus, and return focus after dialogs close. Check contrast and announce asynchronous feedback so state changes are perceivable.

## FES-013 — Localization and Formatting

Use English for the MVP. Establish centralized approaches to localization and formatting, including user time zone awareness.

Centralize English messages and date and number formatters. Apply the User’s time zone to instants and preserve calendar-only dates to prevent day shifts. A localization library remains an implementation choice.

## FES-014 — Frontend Naming and File Structure

Follow consistent React and FSD naming conventions, PascalCase component names, use-prefixed hooks, public slice APIs, and established repository file conventions.

Follow local patterns such as `AppProviders.tsx` and descriptive hooks like `useIssueFilters`. Import downward through slice exports. Avoid peer coupling and deep imports that expose internals. Document justified deviations under FA-003.

## FES-015 — Frontend Security

Render untrusted content safely and sanitize where necessary. Frontend permission checks improve UX but must never replace server-side authorization.

Render Issue text as React text nodes. Sanitize allowed rich content before HTML insertion because raw markup can execute hostile content. Handle server denial even when an action appeared available.

## Illustrative query key factory

For a Workspace list, assume non-secret scope identifiers and normalized filters including pagination and ordering. Key partitioning alone cannot handle revocation.

```ts
// Avoid — different accounts and Workspaces share one entry.
const unsafeKey = ['issues']

// Prefer — retain a prefix for targeted invalidation.
const issueKeys = {
    list: (accountId: string, workspaceId: string, filters: string) =>
        ['issues', accountId, workspaceId, 'list', filters] as const,
}
```
