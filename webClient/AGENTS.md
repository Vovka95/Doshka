# Frontend work

Apply [root instructions](../AGENTS.md) first. Treat the [Frontend architecture](../docs/architecture/frontend-architecture.md) and [engineering standards](../docs/engineering/frontend-engineering-standards.md) as targets. Inspect current slices, packages, contracts and tests before assuming availability.

## Structure and UI

- Follow Feature-Sliced Design dependency direction from App through Pages, Widgets, Features, Entities and Shared. Import lower layers through public APIs. Avoid cross-slice dependencies at the same layer and external deep imports.
- Keep React components focused, props typed and rendering pure. Derive visible data during render. Extract hooks for cohesive interaction or lifecycle behavior.
- Use typed React Hook Form and Zod for non-trivial forms with explicit defaults, field errors and predictable submission. Avoid duplicate state.
- Follow shared styling conventions and design tokens. Use semantic controls, accessible labels, keyboard navigation, visible focus and accessible feedback for errors and loading.

## Data and navigation

- Follow [state ownership](../docs/adr/ADR-003-frontend-state.md). TanStack Query owns server state. Use scoped keys, controlled invalidation and mutation reconciliation. Keep transient UI state local and reserve Zustand for shared client-owned state.
- Use generated contracts at the [API boundary](../docs/architecture/api-architecture.md) when available. Check generation gaps before proposing changes. Centralize HTTP and session handling.
- Isolate private queries by account and authorized scope. Prevent stale responses and cached private data surviving logout, account changes or lost access. Follow [session rules](../docs/adr/ADR-007-sessions.md).
- Read Workspace context from the URL and validate access. Keep Personal Space routes and queries distinct. UI guards cannot enforce Backend authorization.
- Reuse [Shared Issue Views](../docs/adr/ADR-011-issue-views.md) across contexts with separate authorized data and preferences. Derive rows from query results and filters, using server totals for pagination.

## Verification

Follow [Frontend and E2E testing](../docs/testing/frontend-and-e2e-testing.md). Cover component states and accessibility, simulated-server integration, cache isolation, navigation and critical browser journeys by risk. Report missing tooling and unexecuted checks explicitly.
