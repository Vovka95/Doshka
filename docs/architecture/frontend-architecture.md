# Doshka frontend architecture

[Architecture guide](README.md) · [Principles](principles.md) · [System architecture](system-architecture.md) · [Backend architecture](backend-architecture.md) · [Product baseline](../product/README.md)

## Overview and status

Doshka runs a React and TypeScript SPA built with Vite in the `webClient` npm workspace. Under SA-001, SA-004 and SA-008, Vercel serves the independently deployed client. The browser calls the NestJS REST API on Render over HTTPS. Only the backend authorizes operations, applies business invariants and coordinates durable writes. The client presents authorized projections, collects intent and reconciles results. It has no direct database or email-provider access.

**Approved target.** The two decision tables govern the design. The [MVP scope](../product/scope.md) and product rules govern behavior. The slice map, imports, routes, key shapes and interactions below illustrate how to satisfy those decisions. They leave exact interfaces and implementation choices open. Evolve existing flows incrementally under AP-010. Deployment, compliance and audit remediation are outside this document.

## Current implementation

| Repository evidence | Difference from target |
|---|---|
| [Dependencies](../../webClient/package.json), [providers](../../webClient/src/app/providers/AppProviders.tsx), [login form](../../webClient/src/features/auth/ui/login/LoginForm.tsx) and [Shared UI](../../webClient/src/shared/ui/index.ts) | The stack and form, translation and UI building blocks already exist. The current tree has App, Pages, Widgets, Features and Shared. The Entity examples below are prospective. |
| [App routes](../../webClient/src/app/router/routes/app.routes.tsx) import Auth UI directly and mount [placeholder pages](../../webClient/src/pages/pages.tsx) under flat paths such as `/app/issues`. | Auth guards alone do not establish Workspace context. The shared Issue View and distinct personal queries are target responsibilities. Inbox and Wiki placeholders confer no MVP scope. |
| [HTTP client](../../webClient/src/shared/api/http/api.ts) imports the Auth store and [session helper](../../webClient/src/features/auth/lib/authSession.ts), which calls [Auth API](../../webClient/src/features/auth/api/authApi.ts), which imports the client. [HTTP config](../../webClient/src/shared/api/http/httpConfig.ts) imports App environment configuration. | This cycle and both upward dependencies conflict with FA-003 and FA-009. The interceptor clears session state on refresh failure without classifying connectivity separately. |
| [Query defaults](../../webClient/src/shared/config/queryClient.ts), [current user query](../../webClient/src/features/auth/model/hooks/useMeQuery.ts) and [keys](../../webClient/src/shared/lib/react-query/keys.ts) | The current key is `['auth', 'me']`. Session reset with a QueryClient requests cancellation and sets that entry to null. This does not establish isolation or late-response protection for future private collections. |

## Approved frontend decisions

| ID | Decision | Direction |
|---|---|---|
| FA-001 | FSD layers | Use App, Pages, Widgets, Features, Entities and Shared as needed. |
| FA-002 | Public API | Consume explicit slice exports. Avoid external deep imports. |
| FA-003 | Slice dependencies | Import downward and isolate peer slices. Justify and document exceptions. |
| FA-004 | Feature organization | Group coherent user capabilities. Avoid splitting each control into a feature. |
| FA-005 | Entity organization | Co-locate reusable domain types, UI, models and related data access. |
| FA-006 | Server state | Use TanStack Query as primary owner. Avoid server mirrors in Zustand. |
| FA-007 | Client state | Prefer local React state. Reserve Zustand for shared client concerns. |
| FA-008 | Forms | Use React Hook Form and Zod for non-trivial forms. |
| FA-009 | HTTP | Keep Shared transport independent. Integrate Auth through explicit contracts without upward imports or cycles. |
| FA-010 | Workspace routing | Read context from the URL, validate access and route Personal Space separately. Backend authorization remains mandatory. |
| FA-011 | Cache isolation | Scope keys, control invalidation, clean private data on identity or access changes and prevent obsolete responses from restoring it. |
| FA-012 | UI components | Preserve Tailwind and Radix UI. Keep universal primitives in Shared and domain UI with its owner. |
| FA-013 | Errors | Normalize failures and distinguish loading, empty, error, denied and disconnected states. Connectivity loss alone cannot establish session loss. |
| FA-014 | View architecture | Share filtering, sorting, grouping and display models across distinct layouts. |
| FA-015 | Module structure | Add only useful segments from `ui`, `model`, `api`, `lib` and `config`. |

## Approved frontend module boundaries

| ID | Decision | Direction |
|---|---|---|
| FMB-001 | Slice granularity | Extract for a distinct responsibility or justified reuse. Keep page-specific work local where appropriate. |
| FMB-002 | View composition | Configure one Issue View with separate List and Board layouts per context. |
| FMB-003 | Collection queries | Prefer backend filtering, sorting and pagination at scale. Allow local work on small or fully loaded sets. Never represent partial calculations as complete. |
| FMB-004 | Query ownership | Use entity queries, feature orchestration and justified specialized reads for particular contexts. |
| FMB-005 | View preferences | Persist privately by user and context on the backend. Keep temporary changes local. |
| FMB-006 | URL state | Encode navigation and appropriate View parameters. Keep unrelated UI state out. |
| FMB-007 | Optimistic updates | Use selectively with rollback, error feedback and reconciliation or invalidation. |
| FMB-008 | Enforcement | Combine documented rules, automated import checks and review. Engineering Standards selects tooling. |

## Feature-Sliced Design

Arrows show allowed **source imports** in a representative composition. Any layer may skip intermediate layers to reach a lower public interface. App and Shared organize application wiring and technical segments respectively. Pages, Widgets, Features and Entities organize independent slices.

```mermaid
flowchart TD
    App["App composition"] --> Pages["Pages"]
    App --> Auth["Features / Auth"]
    App --> HTTP["Shared / HTTP"]
    Pages --> View["Widgets / Issue View"]
    Pages --> Workspace["Entities / Workspace"]
    View --> Edit["Features / Edit Issue"]
    View --> Issue["Entities / Issue"]
    View --> Pref["Entities / View Preference"]
    View --> UI["Shared / UI"]
    Edit --> Issue
    Edit --> Workflow["Entities / Workflow"]
    Auth --> HTTP
    Issue --> HTTP
    Pref --> HTTP
    Workspace --> HTTP
    Workflow --> HTTP
```

| Layer | Responsibility and illustrative public surface | Allowed lower layers |
|---|---|---|
| App | Bootstrap providers, React Router, session lifecycle, public environment settings and QueryClient. Expose the application entry to the host. | Pages, Widgets, Features, Entities, Shared |
| Pages | Interpret validated route inputs and compose screens. Export page components such as ProjectIssuesPage. Keep one-off Project summaries here. | Widgets, Features, Entities, Shared |
| Widgets | Assemble substantial reusable regions. Export IssueView accepting context, supported controls and navigation callbacks. | Features, Entities, Shared |
| Features | Coordinate intent, forms, errors and mutations. Export IssueEditor, a status action or Auth bootstrap and session operations. | Entities, Shared |
| Entities | Represent reusable concepts. Export Issue summary types, IssueCard, scoped query definitions and operations, or Workflow status selectors. | Shared |
| Shared | Offer domain-neutral HTTP, normalization, formatting and primitives such as Button and Modal through focused entry points. | None |

### Public interfaces and placement

- A slice can export selected values and types through its root `index.ts`. A Widget can import `IssueCard` from `@/entities/issue`. Keep `@/entities/issue/ui/IssueCard` private. Inside that slice use direct relative paths such as `../model/types` to avoid cycling through its own entry point. Avoid wildcard re-exports of internals and layer-wide barrels.
- Apply the same direction to types, aliases and re-exports. A Feature cannot import another Feature. Compose siblings in a Widget or Page. An Issue entity can carry a Project reference without importing the Project slice. A higher consumer combines their public reads. Pass values and callbacks down to avoid lower imports of routes, layouts or session stores.
- Keep a single-page section in the Page until its responsibility or reuse warrants extraction. Keep related editing actions together if they share a lifecycle. A status selector used across forms can belong to Workflow. Its generic menu belongs in Shared. Repeated use of a business rule never makes it domain-neutral.
- For a proposed exception, record the affected imports, need, alternatives, risks and review or removal condition. Check for cycles and seek architectural review. No exception is assumed here.

### Illustrative target tree

Paths are examples under `webClient/src`. Braces abbreviate alternatives or sibling entries. Only selected files are shown.

```text
app/
  config/routes.ts
  providers/AppProviders.tsx
  router/router.tsx
pages/
  project-issues/{index.ts,ui/ProjectIssuesPage.tsx}
  workspace-issues/{index.ts,ui/WorkspaceIssuesPage.tsx}
  personal-space/{index.ts,ui/PersonalSpacePage.tsx}
widgets/issue-view/
  index.ts
  ui/{IssueView,List,Board}.tsx
  model/{context,display}.ts
  api/personalIssues.ts
features/
  auth/{index.ts,model/session.ts,api/auth.ts}
  edit-issue/{index.ts,ui/IssueEditor.tsx,model/schema.ts}
entities/
  issue/{index.ts,api/queries.ts,ui/IssueCard.tsx}
  workflow/{index.ts,model/status.ts}
  workspace/{index.ts,api/access.ts}
  view-preference/{index.ts,api/preferences.ts}
shared/
  api/http/index.ts
  ui/index.ts
  lib/format.ts
```

Use `ui` for rendering and interaction, `model` for state, validation and selectors, `api` for request mapping and query definitions, `lib` for focused helpers and `config` for stable settings. Omit unused segments. A frontend slice can combine several backend projections. Backend module boundaries do not dictate a one-to-one slice map.

## State management

| Concern | Owner | Lifetime and update rule |
|---|---|---|
| Identity, grants, Issues, Projects, Workflows and saved settings | TanStack Query | Cache backend results for their authorized scope. Read through the owning query. |
| Navigation | React Router and URL | Derive current context on direct entry, navigation and history changes. |
| Temporary interaction | Local React state | Keep open menus, drag previews and unsaved View controls near their consumer. Reset context-specific state on departure. |
| Shared client UI | Zustand | Use for genuinely distant consumers such as a toast queue. Clear private notices on account changes. |
| Form draft | React Hook Form and Zod | Initialize from authorized data, validate input and map safe field errors. Protect dirty edits during refetch. Reset on success, dismissal or scope loss. |
| Persistent preferences | Backend via Query | Separate profile, language, theme and timezone from per-context View preferences. Save through mutations. |
| Derived values | Render logic or selectors | Compute visible columns, action availability and grouping from current inputs. Avoid synchronized copies in stores. |

A form draft represents pending intent. It cannot establish durable state. For example, validate Start Date ≤ Due Date when both exist, then let the backend recheck dates, current membership and references. Display backend Project progress. A filtered page cannot establish eligible leaf counts across archived and active Issues (BR-PRJ-001–004).

## HTTP and authentication

**Shared** exposes a configurable transport and a narrow contract for obtaining request authorization context and reporting authentication outcomes. Accept public configuration, request data and cancellation signals. Normalize request preparation, connection, HTTP and unexpected response failures into consistent categories with safe details and correlation information when available. Keep routes, session policy, QueryClient updates and feature imports out of transport.

**Auth** provides identity bootstrap, sign-in, verification, recovery, session management and logout capabilities. Its API uses Shared transport. Keep authentication operations independent of any hook that would recursively trigger the same operation. Distinguish rejected login input from confirmed loss of an established session. Preserve independent sessions, separate current and all-session logout, retain the current session on password change and require login after reset (BR-AUTH-002–008).

**App** supplies configuration and connects Auth capabilities to the Shared contract before protected queries run. It coordinates identity transitions, cache cleanup and navigation. A runtime callback supplied by App does not require Shared to import Auth. Guard delayed callbacks against identity changes. Do not replay a consequential request solely because authentication or connectivity recovered.

Entity and specialized API owners adapt documented response DTOs into frontend models (BA-007, BA-009). Never import NestJS internals or persistence entities. Keep browser artifacts free of secrets and separate environments. Use safe structured diagnostics for frontend failures, excluding credentials, raw bodies and unnecessary personal data (SA-007, SA-009).

## Routing and Workspace context

Illustrative browser paths are independent of API endpoints.

| Path | Context |
|---|---|
| `/workspaces/:workspaceId/issues` | Workspace collection |
| `/workspaces/:workspaceId/projects/:projectId/issues` | Project within that Workspace |
| `/personal/assigned`, `/personal/created` | Distinct My Issues contexts |
| `/personal/today`, `/personal/upcoming` | Personal date contexts |

1. App resolves verified identity before mounting protected content. Validate path and query inputs. Use stable identities, since changing a Workspace prefix changes displayed Issue identifiers (BR-WS-011).
2. Resolve current access via Workspace queries. Check a nested Project against that Workspace. Gate dependent reads and actions while unresolved. Direct links and browser history follow the same checks. Invitation acceptance, deletion and restoration use their limited paths (INV-WS-009).
3. Pages pass validated context down. A personal route needs no selected Workspace and remains usable with zero memberships. Treat optional Workspace filters as restrictions on the authorized set. Never broaden an invalid selection silently.
4. Put meaningful navigable parameters such as a layout or filter selection in the URL where appropriate. Exclude credentials, sensitive drafts, transient dialogs and hover state. For example, a validated URL override can take precedence over saved preferences and then defaults. Navigation alone need not overwrite preferences. Keep a single owner for each applied parameter.

Backend Workspaces policies govern every request (BMB-003). The UI evaluates current actor, target and lifecycle for affordances. An Admin can manage Members and Viewers only. Project Lead adds no grants. A Member may edit another author's active Issue. A Viewer can save personal settings. Never infer a role in one Workspace from another.

## Query ownership and isolation

Entities own reusable keys, detail and collection queries and related API calls. Features orchestrate user mutations and affected entity invalidations. A Widget or Page may own a specialized read when context changes the projection, as with Personal Space (BMB-005–006). Keep the personal query and its invalidation logic together. For example, the Widget can react to an edit result and refresh its projections without the Feature importing the Widget. Ensure edits from other screens also invalidate those projections through higher-level composition or a reusable lower-level query owner.

### Key design

Include every input that changes the result. Use stable IDs, canonicalize unordered filter sets, retain sort precedence and distinguish absent filters from empty selections. Example key families follow. The private scope represents the account and current session lifetime without storing credentials in keys.

| Family | Illustrative dimensions after private scope |
|---|---|
| Workspace detail | Workspace, Workspace ID, resource kind, resource ID |
| Issue collection | Workspace, Workspace ID, Issues, optional Project ID, archive mode, filters, ordering, requested grouping, page |
| Personal collection | Personal, context, authorized Workspace selection, archive mode, filters, ordering, relevant local date and timezone, page |
| Search | Search, Workspace ID or personal scope, applicable restrictions, search input, page |
| View preference | Preferences, context kind, applicable Workspace and Project IDs or personal view identity |

Include authorization changes in scope identity or retire affected entries on change. An unfiltered personal result also depends on current memberships. Include layout or visible properties only when they change the requested projection. Avoid logging private keys. Resolve bootstrap identity separately from account-bound reads.

### Cache transitions

- **Mutation success.** Update exact entries only from authoritative results of matching shape and scope. Invalidate affected lists across filters and pages, details, search, counts, personal projections and Project progress where relevant. Include both Projects on a move. Refresh affected category-based views after Workflow changes. Recheck date views at a local day boundary or timezone change.
- **Ordinary Workspace switch.** Stop observing the old route, cancel obsolete reads and discard local selections. Never show previous-scope placeholder data. Independently keyed old data may remain only while authorized. Validate access on return.
- **Role change or loss of access.** Immediately restrict affected actions on learning of the change. Suspend affected reads and hide unverified results. Refresh membership and permissions. Remove unauthorized details, lists, search, context preferences and dependent projections, including personal totals and pages that may contain mixed results. Rebuild from authorized reads. Denial of one action alone does not prove loss of all membership.
- **Logout, confirmed session loss or account change.** Block private rendering and new private work first. Retire the old scope, cancel outstanding reads, remove private query and mutation data and clear scoped forms, stores and pending UI. Establish fresh identity before enabling new reads, even when signing back into the same account. Local cleanup cannot prove server-side logout.

**Late completion rule.** Cancellation and invalidation alone are insufficient. For example, capture the current session and access generation at dispatch. Retire it before cleanup, including for affected aggregate queries. Propagate cancellation to transport and reject stale results before Query can accept them. Ensure retired queries cannot retry or refetch into the new scope. Check the captured scope again before any manual cache write, optimistic rollback, navigation or notification. Drop obsolete success and failure handlers even if the request ignores cancellation. A write may already have committed. Reconcile only through currently authorized reads.

### Optimistic writes

Prefer waiting for confirmation when the effects are broad or hard to reverse. For a reversible Board move, prevent older reads from overwriting the preview, capture the affected prior state and mark the change pending. On success reconcile with the server and invalidate affected projections. On rejection undo only that pending change within its still-authorized scope, explain the failure and refresh. If another change intervened, avoid restoring an outdated snapshot. On uncertain delivery reconcile before repeating. Specific conflict and rollback interactions remain open under DD-020.

## Issue View architecture

Pages provide context and navigation. The Issue View Widget combines the effective controls, preference read, bounded collection and allowed actions. Both layouts consume the same model. List owns row rendering and Board owns columns, cards and drag interaction. Neither layout owns a second query policy or a separate transition rule.

```mermaid
flowchart LR
    Context["Validated page context"] --> Model["Issue View model"]
    Preferences["Personal preferences and temporary controls"] --> Model
    Model --> Read["Scoped collection query"]
    Read --> Result["Authorized rows and result metadata"]
    Result --> List["List"]
    Result --> Board["Board"]
    List --> Action["Edit Issue feature"]
    Board --> Action
    Action --> Write["Original Workspace Issue operation"]
    Write --> Reconcile["Reconcile affected queries"]
```

Arrows here show runtime data and intent, including results flowing back to consumers. Each row below supports List and Board.

| Context | Read constraints | Status grouping |
|---|---|---|
| Workspace Issues | Authorized Workspace, including projectless Issues | Concrete Workspace Issue statuses |
| Project Issues | Same Workspace and selected Project | Same Issue workflow as Workspace, independent of Project statuses |
| Assigned to me | Current user is Assignee | System categories |
| Created by me | Current user is author, even when assigned to another | System categories |
| Today | Assigned, incomplete, Start Date today or Due Date today or overdue | System categories |
| Upcoming | Assigned, incomplete, future Start Date or Due Date | System categories |

Personal Space uses backend projections of the user's own authorized Issues across current memberships. Support filtering by one or several Workspaces. Keep global status semantics when narrowing a personal query. My Issues permits undated, Completed and Canceled records and provides separate archived views. Hide archived Issues by default. Today and Upcoming use the user's timezone, exclude undated Issues and exclude Completed and Canceled by category. Do not infer exclusivity between date views (DD-018). Ordinary views and search exclude soft-deleted records. Workspace search stays within the current Workspace. Personal search stays within authorized own work.

### Collection and display model

- Apply OR within a filter and AND between filters. For example, two selected priorities match either priority and must also satisfy the selected Assignee filter. Specific supported fields remain open. Represent sorting, grouping and visible properties independently from layout rendering.
- Support grouping by Status, Priority, Assignee and Project. Distinguish Workspace-specific identities even when names coincide. For global Status use Backlog, Unstarted, Started, Completed and Canceled (DOM-CFG-002). Display names cannot determine completion.
- For large collections ask the backend to authorize, filter and order before pagination. Request complete group counts or summaries when needed. Local operations suit small complete catalogs or fully loaded results. A partially loaded column cannot establish that another column is empty. Indicate incomplete results when totals are unavailable.
- Read and persist layout, filters, sorting, grouping and visible properties privately per user and context. Keep temporary controls local until applied. Validate restored choices against current access and available options. A preference cannot grant access or overwrite another context.

### Status interaction and extensions

A status-column drop and an accessible keyboard action invoke the same Feature. Check current editability per Issue. Resolve a Workspace drop to its concrete status. On a global Board offer a concrete destination in the chosen category from the original Workspace's Issue workflow. Never send a category as a substitute for a status or borrow another Workspace's status. Any authorized workflow transition is allowed. Respect manual parent completion and offer completion of outstanding children (ISS-009–010). The backend rechecks permissions, lifecycle and references on the original Issue. Personal Space owns no parallel writes.

Non-status dragging is uncommitted. Calendar could later consume the same context and display model through a separate layout. Named Saved Views could later supply configuration. Both require post-MVP decisions (VW-006, DD-025). Neither needs a placeholder slice.

## UI and failure handling

Compose Tailwind styling and Radix UI behavior in accessible Shared primitives. Keep Issue cards and status labels in their domain slices and page-specific navigation with its consumer. Support desktop-first responsive use on tablet and mobile, visible focus, keyboard alternatives to dragging and announced feedback. Target WCAG 2.2 AA. Keep English messages localizable and formatting sensitive to timezone and locale.

| Situation | Presentation and recovery |
|---|---|
| Initial load or background refresh | Indicate progress. Retain prior content only for the same authorized context when safe. |
| Successful empty result | Distinguish no memberships, no Issues and no matches. Offer relevant permitted actions or filter reset. |
| Invalid input or rejected operation | Map validation to fields, preserve safe drafts and explain correction. On conflict refresh authoritative state. |
| Authentication failure | Let Auth establish whether identity is lost. On confirmed loss retire private state and require authentication. |
| Authorization failure | Stop the denied action, suppress affected private data and revalidate access. Keep unrelated authorized contexts available. |
| Timeout or connection loss | Show connection or uncertain outcome feedback. Retry safe reads when appropriate. Avoid forced logout, blind write retries and promises of offline synchronization. |
| Unexpected failure | Contain the error in the affected view, offer safe recovery and report sanitized diagnostics. |

## Representative workflows

1. **Create Issue** (FR-ISS-001, 004, 012). A Workspace or Project Page supplies validated scope. The editing Feature loads Entity options for members, workflow, Labels and optional Project. Move from local draft through validated submission to pending. The backend checks create rights, hierarchy and same-Workspace references, then allocates the number. Use the returned identity, close the successful draft and refresh relevant collections and progress. Keep a correctable draft on validation failure.
2. **Change Issue Status** (FR-ISS-005, FR-VW-010). The Widget passes a row action or Board intent to the Feature. Resolve a valid status through Workflow data and submit the original Issue mutation. Pending becomes confirmed or reconciled after rejection. Refresh detail, Board and List projections, date views and progress. A stale grant cannot override backend denial.
3. **Switch Workspace** (FR-WS-002). A switch action navigates through App routing. The Page drops previous context state and waits on the target Workspace access query. Mount target queries only after verification. A denied deep link yields an access state without revealing the previous Workspace or loading the requested collection.
4. **Load Personal Space Issues** (FR-PS-001–007). App verifies identity. The personal Page selects context and the Widget resolves preferences and its specialized personal read. The backend restricts results before pagination. Render loading, authorized rows or a valid empty result. Each action retains original Workspace identity and permissions.
5. **Filter and sort** (FR-VW-003–005). Widget controls collect temporary selections. Apply validated parameters through the Page for URL-backed fields, reset pagination and select a new Entity or personal query key. The backend applies scope and criteria before returning the bounded result. Late pages cannot replace the current selection.
6. **Switch List and Board** (FR-VW-001–002, 006). The Widget changes the layout in the effective View model and clears layout-only interaction state. Reuse authorized results for equivalent projections. Request a scoped grouped projection if needed. Preserve filters and permissions. Changing layout never changes an Issue.
7. **Save View preferences** (FR-VW-007). The Widget submits temporary settings through the preference mutation for the captured context. The backend validates ownership and scope, including a Viewer's right to personal settings. Update that preference entry on confirmation. Keep the previous saved value and allow correction on failure. Ignore obsolete completions.
8. **Logout or change account** (FR-IAM-007–009). Auth requests the intended backend session operation. App gates private content and retires the old scope as the transition starts. Cancel and purge private work before mounting a new identity. Distinguish confirmed termination from a lost response. Re-establish verified identity before enabling new account queries.

## Enforcement and verification

Under FMB-008, automated checks should resolve aliases, type imports and re-exports, reject upward dependencies, peer imports and private paths, and detect cycles. Include the Shared HTTP to Auth dependency as a negative case. Reviewers check actual responsibilities, documented exceptions, scope-sensitive reads and cleanup paths. Engineering Standards will choose tooling. These are target checks.

- **Unit** — Check filter algebra, stable key construction, distinct personal contexts, timezone boundaries, status mapping, form errors and Viewer actions.
- **Integration** — Exercise App wiring with transport failures, delayed results and canceled requests. Resolve an account A read after B signs in and reject an old optimistic move after revocation. Assert no stale cache entry, rollback, toast or render. Test partial Board counts, preference isolation and invalidation after status category changes.
- **End to end** — Test direct links, back navigation, zero memberships, mixed roles across Workspaces, denied writes, loss of membership during a personal read and uncertain create outcomes. Verify keyboard status changes and focus recovery across layouts with isolated test data.
- **Compatibility and performance** — Exercise the latest two stable major versions of Chrome, Safari, Firefox and Edge. Plan for 10,000 Issues per Workspace. Measure p75 LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1 against representative screens. Assess API p95 read, write and search targets separately. These are objectives pending DD-024.

## Traceability and open decisions

Use the [functional catalog](../product/functional-requirements.md), [domain model](../product/domain-model.md), [business rules](../product/business-rules.md), [permission matrix](../product/roles-and-permissions.md) and [quality objectives](../product/non-functional-requirements.md) together. References below identify primary constraints and verification priorities.

| Frontend decisions | Architectural basis | Product references |
|---|---|---|
| FA-001–005, FA-015, FMB-001, FMB-008 | AP-002–005, AP-009–010, SA-001, BA-009–012 | NFR-MNT-001–004, NFR-TST-001–002 |
| FA-006–008, FA-011, FMB-003–005, FMB-007 | AP-006, AP-008, SA-003–004, BA-007–009, BMB-005–006 | FR-USR-001–004, FR-ISS-001–012, FR-PRJ-007, BR-PS-009, NFR-PERF-002–003, NFR-REL-001–004 |
| FA-009–010, FA-013, FMB-006 | AP-006, AP-008, SA-003–004, SA-007–009, BMB-003 | FR-IAM-001–010, FR-WS-002, FR-MEM-005–007, AUTHZ-008–010, NFR-SEC-001–002, 004–011, NFR-OFF-001, NFR-OBS-002 |
| FA-012, FA-014, FMB-002 | AP-003, AP-005, SA-001, BMB-002, BMB-005 | FR-PS-001–007, FR-VW-001–010, VW-001–009, BR-PS-001–009, FR-CFG-002–007, NFR-UX-001–002, NFR-ACC-001, NFR-LOC-001, NFR-BRW-001, NFR-PERF-001 |

Consult [deferred decisions](../product/deferred-decisions.md) before implementing affected flows.

- **Security Architecture** requires in-memory access tokens, protected HttpOnly refresh cookies, coordinated rotation and live session checks. Tab protocol and access-change notifications remain open (DD-001–004). Client cleanup applies when a change becomes known. The backend must enforce current grants immediately.
- **API Architecture** defines errors, contract generation and bounded retrieval conventions. Feature endpoints and payloads remain open. Product decisions still govern date overlap, supported properties, ordering fields, preference keys and reset, Board destination and conflict UX, and search semantics (DD-018–021).
- **Feature design** must resolve relevant invitation, ownership, lifecycle, hierarchy and configuration cases with the product owner (DD-005–017, DD-022). Theme defaults, language selection and measurement plans remain open (DD-023–024). Exact slice boundaries and browser paths can evolve with demonstrated needs.
