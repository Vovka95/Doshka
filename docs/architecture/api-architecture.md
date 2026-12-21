# Doshka API architecture

[Architecture guide](README.md) · [Product baseline](../product/README.md)

The Frontend calls a REST API exposed by the NestJS modular monolith. Controllers translate HTTP requests into application operations. Business modules own the rules and results. A single operation can coordinate several modules in one transaction. Personal Space composes reads across authorized Workspaces and directs changes to the original resources.

The decisions below govern the target. The namespace map is a working design. Paths beyond that map, parameter spellings, example fields, error codes and workflow responses illustrate how to apply the decisions. They do not establish a complete endpoint inventory or required payloads.

## Approved decisions

| ID | Contract rule |
|---|---|
| API-001 | Version public routes under `/api/v1` and migrate deployed clients in stages. |
| API-002 | Name plural resource collections and expose complex workflows explicitly. |
| API-003 | Put Workspace identity in scoped paths. Independently verify membership, permission and ownership of every referenced resource. |
| API-004 | PATCH ordinary partial changes. Give complex transitions dedicated operations. |
| API-005 | Return explicit Response DTOs directly. Use consistent collection metadata without a universal envelope. |
| API-006 | Use RFC 9457 Problem Details with stable codes, correlation IDs and applicable field errors. Sanitize failures. |
| API-007 | Match HTTP status to operation outcome. Security Architecture owns existence disclosure. |
| API-008 | Use cursor pagination for large or changing sets. Bound small sets explicitly. |
| API-009 | Allow typed filters and sorts only. Combine values by OR within a filter and filters by AND. |
| API-010 | Share List and Board criteria. Query groups separately where completeness or independent continuation requires it. |
| API-011 | Derive OpenAPI from Backend controllers and DTOs and verify freshness and compatibility. |
| API-012 | Generate TypeScript contracts from OpenAPI. Keep Axios and TanStack Query integration application-owned. |
| API-013 | Validate explicit Request DTOs strictly on the server. Zod supports form UX. |
| API-014 | Select retry protection and concurrency controls by operation risk. |
| ARE-001 | Address resources by stable UUID. Display and search Issues by identifiers such as `DSK-42`. |
| ARE-002 | Filter Workspace Issues by `projectId` for Project collections. Keep one Issue mutation surface. |
| ARE-003 | Select Assigned to me, Created by me, Today or Upcoming on `/me/issues` before applying extra filters. |
| ARE-004 | Use `/actions/:action` for business commands. Model workflows with independent lifecycles as resources. |
| ARE-005 | Use `/auth` for authentication flows and `/me` for self-service resources, preferences and sessions. |
| ARE-006 | Return paged results as `items` and `pageInfo` with `nextCursor` and `hasNextPage`. Justify optional `totalCount`. |
| ARE-007 | Omission preserves a value. Explicit null clears only a clearable field when permitted. |
| ARE-008 | Query groups in context with independent pages where needed. Never infer complete groups from a partial page. |

## Resource map and access

All paths below follow `/api/v1`. In tables, **W** expands to `/workspaces/:workspaceId`. Parameter names following a colon stand for path values. The owner is the Backend business module responsible for the operation, independent of controller placement.

| Namespace | Owner | Scope and authorization |
|---|---|---|
| `/auth` | Auth | Signup, verification, login, recovery and credential flows. Apply flow-specific identity checks. Require verified email for product access. |
| `/me` | Users | Own profile and account lifecycle. Block soft deletion while owning active Workspaces. Users coordinates recovery with Auth. |
| `/me/sessions` | Auth | Only the actor's independent sessions. Distinguish current logout, targeted termination and logout all. |
| `/me/preferences` | Users | Own theme, language and timezone, independent of Workspace role. |
| `/workspaces`, W | Workspaces | Verified creation and current membership list. Owner/Admin settings. Owner alone deletes with reauthentication and confirmation or restores under lifecycle policy. |
| `W/members` | Workspaces | All roles read. Owner/Admin manage subject to hierarchy. Leaving and removal preserve authorship and clear assignments and Lead references. |
| `W/invitations` | Workspaces | Owner/Admin manage. Acceptance checks the invitation and matching verified account before membership exists. |
| `W/ownership-transfers` | Workspaces | Current Owner initiates with reauthentication. Designated eligible successor accepts. |
| `W/projects` | Projects | All roles read. Member and above create, edit and archive. Owner/Admin delete and restore. Lead grants no rights. |
| `W/issues` | Issues | All roles read. Member and above can change any Issue including assignment, move, archive, deletion and restoration. |
| `W/workflows` | Workflows | All roles read. Owner/Admin manage separate Issue and Project configurations. Issues and Projects own individual transitions. |
| `W/labels` | Labels | Workspace catalog for authorized reads. Member and above manage. Deletion coordinates detachment through Issues. |
| `W/search` | Issues for Issue results, respective owners for other projections | Current Workspace access on every result. Combined search host remains open under BMB-006. |
| `/me/issues` and personal search within it | Personal Space | Own authorized subset only. Issues supplies projections and owns every mutation. |
| `/me/view-preferences` | View Preferences | Only the actor, including Viewers, per accessible context. No shared grants. |

Workspaces owns access policy. Resolve the actor from authenticated context. For ordinary tenant operations verify active Workspace, current membership, action and target restrictions, then constrain reads and writes by Workspace **and** resource identity. Check related IDs even when individually valid. Recheck mutable grants and invariants at the write boundary. No separate Project membership exists. Invitation acceptance and deleted Workspace recovery need their own eligibility checks without opening ordinary tenant reads.

Apply current scope before projections, suggestions, grouping, counts and pagination on every request. Lost access takes effect immediately. Neither a stored preference, a cursor nor an earlier response proves permission. Apply [Security Architecture](security-architecture.md) for enforcement, live sessions, operation-bound reauthentication and disclosure (ARLS-007). From first workspace-scoped persistence, combine application authorization with PostgreSQL RLS. Set verified context locally to each transaction and use its manager throughout. Runtime must neither own protected tables nor bypass RLS. Keep Migration separate ([SECARCH-009, ARLS-001–004](security-architecture.md)).

## HTTP and representation conventions

- Nest only where the parent defines scope or lifecycle. Use plural nouns, lower-case hyphenated path segments and singleton names for unique actor resources. Use UUID path and reference values. Prefix changes update displayed Issue keys while preserving numbers and UUIDs.
- GET reads without changes. POST creates a resource or invokes an explicit command. PATCH changes supplied editable fields. Use PUT only for complete replacement where supported. DELETE suits removal without business choices. Use a POST action when a decision or confirmation needs a structured body.
- Define path, query and JSON body inputs separately. Use camelCase JSON properties and typed query names. Validate requiredness, UUID syntax, enums, lengths, ranges, dates, multiplicity and unknown fields before invoking services. Never bind actor, generated numbers or computed progress from client input. Validate the resulting state after merging a PATCH with stored values. Reject disallowed nulls.
- Serialize calendar dates as `YYYY-MM-DD` and UTC instants as RFC 3339 strings such as `2026-12-21T08:30:00Z`. Preserve calendar dates across timezone conversions. Personal scheduling uses the user's timezone.
- Return JSON projections of authorized fields. Use 200 for reads and changes returning a DTO, 201 for creation with Location when addressable, 204 for successful operations with no body. Use 202 only for accepted unfinished work with documented follow-up. Empty collections return 200.

Example partial change for an editable standalone Issue. The omitted Start Date remains unchanged. The returned object illustrates a compact response.

```http
PATCH /api/v1/workspaces/72888122-1951-4b72-89fa-1fc24668aa63/issues/af696b03-96be-417e-af85-b04acaa82320
Content-Type: application/json

{"dueDate":null}
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"id":"af696b03-96be-417e-af85-b04acaa82320","startDate":"2026-12-21","dueDate":null}
```

## Failures

Use 400 for malformed requests or invalid parameter syntax, 422 for well-formed inputs violating field or cross-field rules, 401 for missing or invalid authentication, 403 for prohibited actions on known resources, 404 for unavailable or inaccessible private resources (ARLS-007), 409 for conflicts with current state and 500 for unexpected failures. If conditional requests are adopted, failed HTTP preconditions use 412. Keep the actual status and Problem Details status equal.

For example, supplying a Due Date earlier than the retained Start Date could return

```http
HTTP/1.1 422 Unprocessable Content
Content-Type: application/problem+json

{
  "type": "about:blank",
  "title": "Unprocessable Content",
  "status": 422,
  "detail": "Due Date cannot precede Start Date.",
  "code": "ISSUE_DATE_RANGE_INVALID",
  "correlationId": "fbd8b465-5249-4735-9afd-412ce90a2fde",
  "errors": [{"field":"dueDate","code":"BEFORE_START_DATE"}]
}
```

Document stable extension codes per operation. Clients branch on status and code and map known field paths to forms. Keep a safe fallback for unfamiliar codes. Omit field errors where irrelevant. Associate the opaque correlation ID with sanitized diagnostic events. Never expose exceptions, stack traces, SQL, credentials, rejected secrets or unauthorized record details. Connection failures without HTTP responses remain transport errors.

## Collection queries

Each operation publishes an allowlist of typed fields, operators, ordering and defaults. The following illustrates candidate parameters where product selection is open. Reject unsupported fields, operators, directions and invalid combinations. Never accept free-form predicates or database expressions.

| Collection | Criteria before paging |
|---|---|
| Workspace Issues | Workspace scope, optional exact Status, Assignee, Label or Project UUID filters where supported. |
| Project Issues | Same collection with exact `projectId`. Preserve that constraint throughout the Project view. |
| Personal Issues | Required view context in these examples, then optional one or several `workspaceId` values and supported Issue filters. |
| Projects | Workspace scope, candidate Project Status or Lead equality and explicit archive selection. |
| Memberships | Workspace scope, candidate role enum equality. Keep pending invitations separate. |
| Workspace search | Typed text query within W. Resolve display keys in context. Searchable entities, fields, matching and ranking remain open. |
| Personal search | Text query on `/me/issues` restricted to the actor's authorized work and selected context. Never search unrelated coworkers' Issues. |

Repeat a query key for alternatives. For example, `statusId=:a&statusId=:b&projectId=:p` means (A OR B) AND P. Intersect with server scope even when no criteria are supplied. Keep archived results distinct from ordinary active results, including separate My Issues archived views. Archiving a Project leaves its Issues accessible. Omit soft-deleted records from ordinary queries and search.

### Personal view predicates

- `view=assigned` selects current assignment to the actor. `view=created` selects authorship independently of assignment. Both allow undated, Completed and Canceled Issues.
- `view=today` requires assignment to the actor and Start Date today, Due Date today or an overdue Due Date.
- `view=upcoming` requires assignment to the actor and a future Start Date or Due Date.
- Both scheduling views exclude Completed and Canceled by system category and exclude undated Issues. Use personal local day boundaries. Overlap policy remains open. Zero Workspaces yields an empty personal collection.

### List traversal

Use a documented stable sort with explicit direction and null ordering plus UUID as the final tie-breaker, including for ranked results. Enforce a positive default and maximum page size per operation. Reject invalid limits. A small configuration set may return all `items` with terminal page metadata when a real bound guarantees completeness.

```http
GET /api/v1/me/issues?view=assigned&limit=1
```

```json
{
  "items": [{
    "id": "af696b03-96be-417e-af85-b04acaa82320",
    "workspaceId": "72888122-1951-4b72-89fa-1fc24668aa63",
    "identifier": "DSK-42"
  }],
  "pageInfo": {"nextCursor":"opaque-continuation","hasNextPage":true}
}
```

Continue with the same criteria and `cursor=opaque-continuation`. End with `{"items":[],"pageInfo":{"nextCursor":null,"hasNextPage":false}}` for an empty result. A nonempty final page uses the same terminal metadata. Only include `totalCount` for a justified consumer need over the full authorized filtered set.

Validate opaque cursors against actor, authorized scope, collection, normalized criteria, view, sort, archive mode and any group dimension and key. Account for changing local days on scheduled views. Reject invalid or mismatched continuations with a safe 400 problem and restart traversal. Stable ordering alone gives no snapshot guarantee during concurrent edits.

### Boards

Apply the same predicates as List before partitioning by Status, Priority, Assignee or Project. Workspace and Project Status columns use concrete Workspace Issue statuses. Global Personal Space uses system categories across workflows. For a global drag, offer a valid destination Status from the Issue's own Workspace and submit the original Issue operation. A category alone cannot select that Status.

A grouped GET can return group descriptors with a bounded `items` and `pageInfo` per group. If group enumeration itself is paged, give it separate outer metadata. Continue one column with its own key and cursor without advancing others. Bound aggregate work across columns. Represent partial results explicitly. Only group locally when the whole authorized set is known to be loaded. Empty columns, missing values, group ordering and exact continuation shape remain open.

## Retry and concurrent change

Evaluate duplicate effects, lost updates and lifecycle races separately. For consequential creates consider an idempotency key scoped to actor, operation and tenant. Check current access before replay, bind the original input and reject conflicting reuse. For edits consider revision preconditions. Document supported retries per operation. Never automatically replay a consequential write solely after a timeout or authentication recovery.

Use transactional application operations for membership acceptance, ownership changes, family moves, Issue numbering and Status replacement. Revalidate state before committing, roll back partial changes and report conflicts safely. Idempotency cannot replace uniqueness or transaction guarantees. Exact keys, retention, locking and version mechanisms remain open.

## Representative interactions

W has the expansion above. Every example inherits the map's access checks and failure conventions. Each row names the coordinating owner, expected success projection or empty response, and examples of rejected input or conflicting state. Detailed DTOs remain open throughout.

| Workflow and illustrative interaction | Responsibilities and checks | Failure cases and open details |
|---|---|---|
| 1. Workspaces · POST `/workspaces` | Verified creator submits settings. Create Owner membership, counter and both valid workflows atomically. Return 201 Workspace. | Reject invalid prefix. Initial Status names and prefix rules remain open. |
| 2. Workspaces · POST `W/invitations`, then POST `W/invitations/:invitationId/actions/accept` | Owner selects Admin, Member or Viewer. Admin selects Member or Viewer. Submit email and role for 201 invitation. Matching verified recipient accepts for 201 membership without creating a Workspace. | Reject forbidden grants, mismatched identity and duplicate active membership. Delivery is separate. Reject expired invitations after 7 days (ARLS-008). Repeat acceptance remains open. |
| 3. Workspaces · POST `W/ownership-transfers`, then POST `W/ownership-transfers/:transferId/actions/accept` | Reauthenticated Owner nominates successor for 201 transfer. Successor accepts for 200 transfer result. Atomically promote successor and demote previous Owner to Admin, maintaining exactly one Owner. | Reject wrong accepter or stale ownership. Expire requests after 24 hours and revalidate both parties (ARLS-009). Evidence format and cancellation remain open. |
| 4. Projects · POST `W/projects` | Member or above submits Project details with optional Lead. Validate current member and Project workflow, applying its default as appropriate. Return 201 Project with zero initial progress. | Reject foreign Status or departed Lead. Description format remains open. |
| 5. Issues · POST `W/issues`, PATCH `W/issues/:issueId` | Member or above supplies Issue details then editable changes. Validate optional Project, one current Assignee, Labels, Issue workflow and one-level family. Allocate a unique sequential Workspace number atomically on create. Return 201 then 200 Issue. | Reject invalid dates, cycles or editing archived records. Completed Projects allow work. Parent completion is manual with an offer to complete remaining children. Choice payload remains open. |
| 6. Issues · POST `W/issues/:issueId/actions/move` | Member or above chooses a same-Workspace Project or no Project. Move parent and children together. Return 200 updated Issue. | Reject a split family, foreign destination or stale family state. Affected-child response detail remains open. |
| 7. Issues · POST `W/issues/:issueId/actions/archive`, `.../actions/delete` or `.../actions/restore` | Member or above archives with children for 200 Issue. On parent soft deletion explicitly delete children or keep standalone for 204. Restore within 30 days for 200 Issue. Unarchive is separate from restore. | Reject missing choice or expired recovery. Independent child archive, restore conflicts and unarchive grants remain open. |
| 8. Projects with Issues · POST `W/projects/:projectId/actions/delete` | Owner/Admin explicitly chooses soft deletion of associated Issues or keeping them projectless. Apply atomically with Project soft deletion for 204. | Reject absent choice or conflicting concurrent changes. Project recovery within 30 days. Reassociation and cascade restoration remain open. |
| 9. Workflows · POST `W/workflows/:workflowId/statuses/:statusId/actions/replace` | Owner/Admin selects valid replacement for in-use Status. Coordinate reassignment through Issues or Projects, preserve valid default and required categories, remove old Status atomically. Return 200 workflow. | Reject wrong workflow, stale replacement or empty required category. Default selection payload remains open. |
| 10. Personal Space · GET `/me/issues?view=today&workspaceId=:workspaceId` | Verified actor requests own assigned Today subset. Recalculate grants and timezone. Return 200 page even when empty. | Reject unknown views or incompatible cursors. Overlap and day-change behavior remain open. |
| 11. Issues · GET `W/issues/groups?projectId=:projectId&groupBy=status` | Any current member requests Project Board. Return 200 groups with independent pages after scoped filtering. Personal Space can analogously expose `/me/issues/groups?view=assigned&groupBy=status` by category. | Reject unsupported dimensions or another column's cursor. Group limits and drag conflicts remain open. |
| 12. View Preferences · PATCH `/me/view-preferences/:preferenceId` | Actor including Viewer updates own existing context layout or criteria. Validate accessible context and supported properties. Return 200 preference without changing shared data. | Deny another actor's preference and reject incompatible grouping. Initial creation, context keys and reset behavior remain open. |

## Contract ownership and verification

1. Backend modules define Request and Response DTOs for wire data. Domain models express invariants. TypeORM entities represent storage and remain internal.
2. Controllers describe paths, inputs, success statuses, error variants and content types. Services or dedicated application operations enforce business rules and map results to public projections.
3. Produce OpenAPI from those controllers and DTOs. Include stable operation identifiers, required versus nullable properties, format constraints, repeated parameters, pagination and Problem Details. Check actual serialization against declared schemas.
4. Generate Frontend TypeScript wire types from the reviewed specification. Avoid imports of server DTO classes or entities. React Hook Form and Zod own editable form values. Map them explicitly to request types, preserving omission and null.
5. Application adapters own Axios calls and TanStack Query keys, invalidation and error mapping. Shared transport accepts Auth integration through App. Partition private caches by identity, scope, view and criteria. Discard stale pages on scope changes and refresh affected List, Board and personal results after writes.
6. For each contract change reproduce the specification and types, compare against the supported baseline, review breaking differences, type-check consumers and run contract tests against actual success and failure responses. Check nullability, empty pages, group continuation, denied access and stale cursors. Block release on undocumented drift or stale artifacts. Engineering Standards selects generators and CI wiring.

## Current implementation and migration

Repository evidence describes existing code only.

- [Bootstrap](../../webApi/src/main.ts) sets the global `api` prefix, transforms inputs, enables whitelisting and rejects non-whitelisted properties. Nest Swagger builds documentation at `/api/docs`. [App controller](../../webApi/src/app.controller.ts) includes health handling.
- [Auth controller](../../webApi/src/features/auth/auth.controller.ts) exposes routes including GET `/api/auth/me`, POST `/api/auth/login`, POST `/api/auth/logout-session-by-id` and GET `/api/auth/confirm-email`. Login returns user and access token, logout returns 204. [Users controller](../../webApi/src/features/users/users.controller.ts) has no handlers. The tenant and personal collections above are target resources.
- [Auth API](../../webClient/src/features/auth/api/authApi.ts) uses [Axios transport](../../webClient/src/shared/api/http/api.ts) with direct Auth imports. [Login types](../../webClient/src/features/auth/model/types/login.types.ts) reuse form values. [User types](../../webClient/src/features/auth/model/types/user.types.ts) require avatarUrl while the [response DTO](../../webApi/src/features/users/dto/user-response.dto.ts) marks it optional. These illustrate why contract comparison matters.

Introduce v1 alongside existing routes. Inventory deployed consumers, ingress, health probes, documentation paths and email links before changing routing. Preserve legacy paths, statuses, payloads and error handling through compatibility adapters sharing application operations. Avoid globally rewriting the prefix or redirecting writes. Test both surfaces.

Publish v1 contracts first, then switch Frontend adapters incrementally, for example from GET `/api/auth/me` to GET `/api/v1/me`. Verify old clients still work and rollback can select the old adapter. Monitor sanitized route usage and errors, communicate deprecation and retire legacy handlers only after supported consumers and outstanding links have migrated or expired.

Within v1 prefer compatible optional additions. Review even additive enum changes against consumers. Treat removals, renamed fields, tightened inputs, changed meanings and incompatible pagination or failure shapes as breaking. Preserve the supported contract through adaptation or introduce a new major URL with another overlap period.

## Traceability and deferred decisions

| Concern | Governing references |
|---|---|
| REST, isolation and responsibility | [Principles](principles.md) AP-004–009, [System](system-architecture.md), [Backend](backend-architecture.md) BA-003–011 and BMB-001–006 |
| Contracts, forms, caches and writes | [Frontend](frontend-architecture.md) FA-008–009 and private query guidance, [Data](data-architecture.md) DA-001, DA-005 and transaction boundaries |
| Account and collaboration | [Functional requirements](../product/functional-requirements.md) FR-IAM, FR-USR, FR-WS, FR-MEM, [permissions](../product/roles-and-permissions.md) AUTHZ-001–010 |
| Projects, Issues and configuration | [Domain model](../product/domain-model.md) PRJ, ISS and DOM-CFG, [business rules](../product/business-rules.md) BR-PRJ, BR-ISS, BR-DEL, BR-CFG and INV-001–010 |
| Personal reads, Boards and search | PS-001–006, VW-001–009, BR-PS-001–009, [MVP scope](../product/scope.md) and [quality targets](../product/non-functional-requirements.md) NFR-PERF-002–003 |

Consult the [decision backlog](../product/deferred-decisions.md) before feature design. DD-001–004 leave identity and recovery details open. DD-012–016 affect lifecycle, numbering and configuration. DD-018–021 leave scheduling edge cases, supported properties, preferences, Board behavior and search semantics open. Cursor encoding, numeric bounds, precise grouped contracts, concurrency mechanisms and performance workloads require later design and verification. These conventions settle the retrieval approach without settling those product choices.
