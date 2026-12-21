# Frontend and E2E testing

[Testing guide](README.md) · [Frontend architecture](../architecture/frontend-architecture.md) · [Issue Views ADR](../adr/ADR-011-issue-views.md)

## From pure logic to integrated screens

**FET-001 — Tooling.** Use Vitest, React Testing Library and User Event for fast feedback through realistic interactions. Verify compatibility with the workspace, Vite aliases, DOM environment and React setup. Apply the same compatibility check to MSW and Playwright.

**FET-002 — Units.** Isolate filter models, sorting, grouping, validation schemas, formatters and other non-trivial logic to pinpoint edge cases. Test equivalent unordered filters, preserved sort precedence, equal dates and timezone-sensitive date labels. Avoid freezing unsettled query semantics.

**FET-003 — Components.** Interact through accessible names, roles, typing and clicks so internal refactors remain possible. Assert visible rows, enabled actions and focus after closing a dialog. Avoid inspecting hooks or private state.

**FET-004 — Integration.** Use MSW at the HTTP boundary with real providers, TanStack Query and routing where relevant. This catches request and rendering mismatches hidden by mocked hooks. For FR-VW-002, exercise the shared Issue View across List and Board. Check filters, sort and grouping reach the server and both layouts represent the same authorized results. Use concrete Workspace statuses and global categories. Never infer complete totals from partial pages. Leave exact Board mechanics open.

**FET-005 — Server state.** Use a fresh query client per scenario to prevent cache leakage. Verify loading, empty, error, success, refetch, mutation and invalidation across affected views. Where optimistic updates apply, reject a write and check rollback preserves newer changes. Delay a response from account A until B signs in. Verify neither the screen nor B's cache accepts it. Repeat after Workspace revocation, including late mutation callbacks.

**FET-006 — Client state.** Exercise public store actions through complex transitions such as changing context with active filters. Assert the resulting public selection to catch stale choices. Verify local state through component interactions. Keep server data under query ownership.

**FET-007 — Forms.** Try invalid dates, correct them, submit and hold the response. Assert pending feedback and one request despite repeated submission. Return server field errors, check actionable feedback and retry successfully. Verify the saved result so a dismissed dialog cannot mask failure.

**FET-008 — Access.** Navigate directly to protected routes with missing, expired and valid sessions. Check redirects, unauthorized states, Workspace context changes and removal of private content on logout, account switch or revocation. Personal Space works with zero memberships. Invalid filters cannot silently widen access. Always verify Backend denial separately because UI restrictions can be bypassed.

## Critical browser journeys

**FET-009 — Browser framework.** Use Playwright in real browsers for risks spanning navigation, identity, persistence and rendering. Representative journeys include the following.

- Register through a captured verification link, set a password, sign in, reload and log out. Confirm a protected deep link no longer exposes data.
- Accept a matching invitation in a second browser context. Change the role, remove membership and verify renewed navigation loses access while authorship survives for remaining members.
- Create an assigned Issue due today. Filter the List and switch to Board. From a global category select a Completed destination from that Issue's own workflow. Reload and check it leaves Today but remains eligible for My Issues (BR-PS-001–007).

**FET-010 — System boundary.** Connect real Frontend and Backend services to isolated test PostgreSQL to expose contract and persistence errors. Replace external systems with controlled non-production adapters. Reserve simulated application HTTP responses for narrower suites.

**FET-011 — Design.** Give each journey independent accounts and fixtures. Locate controls semantically and wait for observable conditions to avoid timing failures. Illustrative Playwright assertions with hypothetical labels follow.

```ts
await page.getByRole('button', { name: 'Save issue' }).click()
await expect(page.getByRole('status')).toHaveText('Issue saved')
```

**FET-012 — Browsers.** Run Chromium for fast PR feedback and Firefox and WebKit for extended engine coverage. Verify actual Safari and Edge separately where compatibility matters. Engine results alone cannot establish support for every browser.

**FET-013 — Accessibility.** Target [WCAG 2.2 AA](../product/non-functional-requirements.md) for MVP. Combine automated checks with keyboard-only journeys, visible focus, dialog focus return and manual checks of critical forms and Board operations. Review error announcements manually because automated scans miss interaction barriers.

**FET-014 — Visual regression.** Compare selected stable critical layouts or components to catch clipping and overlap. Control fonts, data and viewport, review differences and extend coverage when justified. Avoid unstable captures.

**FET-015 — Snapshots.** Prefer behavioral assertions. Use small structural snapshots only for stable outputs whose shape matters and review each change to avoid approving accidental drift.

**FET-016 — Organization.** Colocate units and components with their Feature-Sliced Design slice or segment to clarify ownership. Define separate directories for cross-context integration and E2E to distinguish setup cost. Examples only include `webClient/test/integration/` and `e2e/`.
