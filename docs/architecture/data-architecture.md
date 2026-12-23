# Doshka data architecture

The target is a normalized PostgreSQL database shared by the modular monolith. Workspace is the tenant boundary. Users span tenants. Personal Space reads original Issues through current permissions and routes edits back through Issues. No personal copies, independent Project memberships or stored progress are needed.

This design applies [AP-007–010](principles.md), [SA-003–004](system-architecture.md), [backend module ownership and BA-008](backend-architecture.md) and [frontend query isolation](frontend-architecture.md). The decisions below are approved. From first workspace-scoped persistence, combine application authorization with PostgreSQL RLS. Set verified context locally to each transaction and use its manager throughout. Runtime must neither own protected tables nor bypass RLS. Keep Migration separate ([SECARCH-009, ARLS-001–004](security-architecture.md)). Field layouts, constraint techniques and access paths are logical design proposals, not a physical schema or claims about deployed data.

## Repository baseline

The [initial migration](../../webApi/src/migrations/1772654285985-InitSchema.ts) and entities cover only [User](../../webApi/src/features/users/entity/user.entity.ts), [AuthSession](../../webApi/src/features/auth/entity/auth-session.entity.ts) and [UserToken](../../webApi/src/features/auth/entity/user-token.entity.ts). UsersService, AuthSessionsService and UserTokensService use TypeORM repositories in their features. UUIDs, unique email, token indexes and User references already exist. Physical User deletion cascades to sessions and tokens. That behavior establishes no business deletion policy. Account soft deletion, preferences and tenant data below are target additions.

[DatabaseModule](../../webApi/src/infrastructure/database/database.module.ts) loads [runtime configuration](../../webApi/src/infrastructure/config/typeorm.config.ts) with entity auto-loading and uses `DATABASE_URL`. The [CLI data source](../../webApi/src/infrastructure/config/typeorm-data-source.ts) uses `MIGRATION_DATABASE_URL` and discovers compiled entities and migrations. The shared [database validator](../../webApi/src/infrastructure/config/database.config.ts) checks each PostgreSQL target against trusted policy, rejects the other process’s connection variable and disables schema synchronization for both. Effective database privileges and deployed migration state remain unverified.

## Approved decisions

| ID | Subject | Direction |
|---|---|---|
| DA-001 | Primary Keys | Use UUIDs as stable internal identifiers for primary domain entities. |
| DA-002 | Workspace Isolation | Include explicit workspace identifiers in workspace-scoped entities and preserve cross-entity workspace integrity. |
| DA-003 | Data Normalization | Prefer normalized relational data. Introduce denormalization only when justified by demonstrated requirements. |
| DA-004 | Data Integrity | Combine application-level business rules, database constraints, and transactional consistency. |
| DA-005 | Issue Number Allocation | Use an atomic workspace-scoped counter and a database uniqueness constraint to allocate Issue numbers safely under concurrency. |
| DA-006 | Issue Number Reuse | Never reuse allocated Issue numbers after deletion. Gaps in numbering are acceptable. |
| DA-007 | Entity Lifecycle | Represent archival and soft deletion as distinct lifecycle states, with restoration support according to approved business rules. |
| DA-008 | Date and Time Strategy | Represent timestamps as UTC instants. Use calendar dates for Issue Start/Due Dates and Project Start/Target Dates. Use the user's timezone for personal date-based calculations. |
| DA-009 | Project Progress | Derive Project Progress from eligible Issues according to the approved domain rules. Introduce caching or materialized calculations only when justified. |
| DA-010 | Flexible Data | Use relational columns for primary business data. Allow validated JSONB configuration for flexible UI preferences. |
| DA-011 | Concurrency Strategy | Use transactions, database constraints, atomic updates, and justified locking or version checks to protect concurrent operations. |
| DA-012 | Indexing Strategy | Design indexes based on relationships, constraints, query patterns, and measured performance. |
| DA-013 | Search Strategy | Use PostgreSQL search capabilities for MVP. Introduce dedicated search infrastructure only when justified. |
| DA-014 | Migration Strategy | Use explicit TypeORM migrations with data-preservation checks and recovery planning. Do not rely on automatic production schema synchronization. |
| DA-015 | Historical Authorship | Preserve historical authorship independently of active Workspace Membership. Detailed account anonymization, restoration, and permanent deletion policies remain deferred. |
| RDM-001 | Workspace Ownership | Use the Owner role in WorkspaceMembership as the single authoritative representation of Workspace ownership. Ensure exactly one Owner per active Workspace without maintaining a duplicate ownership field. |
| RDM-002 | Membership Lifecycle | Terminate existing Memberships when users leave or are removed. Create a new Membership when users rejoin through a new invitation. Ensure at most one active Membership per user and Workspace while preserving historical membership records. |
| RDM-003 | Assignee and Project Lead | Reference WorkspaceMembership for Issue Assignees and Project Leads. Validate active membership and matching Workspace. Clear these associations when the corresponding Membership ends. |
| RDM-004 | Ownership Transfer | Represent ownership transfer requests through a dedicated OwnershipTransfer entity with confirmation and lifecycle information. |
| RDM-005 | Workflow Persistence | Use shared Workflow and WorkflowStatus models with explicit Issue and Project workflow distinctions. Prevent cross-workspace and incorrect-workflow status associations. |
| RDM-006 | Issue Number Counter | Maintain a dedicated IssueCounter record per Workspace. |
| RDM-007 | Entity Relationships | Use foreign keys, workspace-aware database constraints, and transactional validation for complex domain invariants. |
| RDM-008 | Lifecycle Persistence | Use separate archivedAt and deletedAt timestamps. Allow additional lifecycle metadata where necessary to support correct cascading restoration without losing previous lifecycle states. |
| RDM-009 | User Preferences | Use a dedicated UserPreferences entity with typed core preferences. |
| RDM-010 | View Preferences | Use a single ViewPreferences model with a unique user/context scope and validated JSONB configuration. Support Workspace, Project, and Personal Space contexts without exposing another user's preferences. |
| RDM-011 | Deletion Integrity | Use explicit deletion policies based on approved business rules. Do not introduce universal automatic cascading deletion of business records. |

## Logical model and relationships

These 16 logical entities need not map one-to-one to tables. Each has a required UUID primary key `id` unless a different key is given. Fields are required unless marked `?`. IDs are UUID foreign keys to the named or described target. **W** means required workspaceId referencing Workspace. **Times** means createdAt and updatedAt instants. **Lifecycle** adds archivedAt? and deletedAt? instants to Times. All At fields are UTC instants. All Date fields are calendar dates. Names, descriptions, codes and hashes are text unless specified. Proposed field requiredness beyond product rules, presentation fields and lifecycle evidence are provisional.

Diagrams show committed relationships. A circle permits zero, a bar denotes one and a fork denotes many. Repeated entities refer to the same records. Role, type and scope restrictions narrow the depicted counts.

### Identity and accounts

| Entity and owner | Fields | Scope and behavior |
|---|---|---|
| User · Users | firstName, lastName, email, password (credential hash), isEmailConfirmed boolean, avatarUrl?, Times, deletedAt? | Activated account with unique email. Pending registration must support proof before password setup (ISL-001–002). Verification gates access. Soft deletion requires resolving active ownership first. Retain creator identity independently of membership. |
| AuthSession · Auth | userId, refreshTokenHash, expiresAt, rotatedAt?, revokedAt?, userAgent?, ip?, createdAt | Track inactivity and absolute expiry independently (ISL-004–006). Expired or revoked sessions cannot refresh. Logout ends one, Logout All ends all. Password change retains only current session and reset ends all. |
| UserToken · Auth | userId, type enum (e.g. email confirmation or password reset), tokenHash, expiresAt, invalidatedAt?, usedAt?, sentAt?, createdAt | User-bound proof. Unique type and hash pair. Reject used, expired or invalidated proofs. Preserve lookup by User and type. |
| UserPreferences · Users | userId as primary key, theme code, language code, timezone identifier, Times | At most one private settings record per User. Update independently of memberships. English only in MVP. Initialization, fallback and account cleanup remain open. |

```mermaid
erDiagram
    User ||--o{ AuthSession : starts
    User ||--o{ UserToken : receives
    User ||--o| UserPreferences : configures
```

### Workspaces and memberships

| Entity and owner | Fields | Scope and behavior |
|---|---|---|
| Workspace · Workspaces | name, prefix, Times, deletedAt? | Private tenant. No owner column. Prefix changes affect display only. No global prefix uniqueness assumed. Soft deletion suspends ordinary access. |
| WorkspaceMembership · Workspaces | W, userId, role enum (Owner, Admin, Member, Viewer), joinedAt, endedAt? | One tenure with one current role. End on leave or removal. Rejoining creates a new ID via fresh invitation. Preserve ended rows. |
| WorkspaceInvitation · Workspaces | W, email, offeredRole enum excluding Owner, inviterMembershipId, createdAt, acceptedAt?, acceptedMembershipId? | Email offer before a User need exist. Proposed unique link to resulting tenure, set together with acceptance time. Expire after 7 days (ARLS-008). Duplicate handling remains open. |
| OwnershipTransfer · Workspaces | W, ownerMembershipId, recipientMembershipId, requestedAt, reauthenticatedAt, acceptedAt?, closedAt?, outcome? code | Distinct tenures as participants. Pending request confers no rights. Record confirmation and successful closure together. Expire after 24 hours (ARLS-009). Other terminal states provisional. |
| IssueCounter · Issues | workspaceId as primary key, lastAllocated integer | Exactly one per Workspace from initialization through recovery. Start at zero for a fresh tenant. Monotonic across all Projects, lifecycle operations and prefix changes. |

```mermaid
erDiagram
    User ||--o{ WorkspaceMembership : holds
    Workspace ||--o{ WorkspaceMembership : records
    Workspace ||--o{ WorkspaceInvitation : scopes
    WorkspaceMembership ||--o{ WorkspaceInvitation : offers
    WorkspaceInvitation o|--o| WorkspaceMembership : creates
    Workspace ||--o{ OwnershipTransfer : tracks
    WorkspaceMembership ||--o{ OwnershipTransfer : requests
    WorkspaceMembership ||--o{ OwnershipTransfer : receives
    Workspace ||--|| IssueCounter : reserves
```

Membership counts include history and deleted Workspaces. An active Workspace always has at least its Owner. A founding membership needs no invitation.

### Projects and Issues

Both entities carry **W**, **Lifecycle**, creatorId referencing User, statusId referencing WorkflowStatus, priority enum (Urgent, High, Medium, Low, No Priority), description? and startDate?. Creator is immutable. Project creator tracking is proposed. Rich text versus Markdown is open.

| Entity and owner | Additional fields | Scope and behavior |
|---|---|---|
| Project · Projects | name, leadMembershipId?, targetDate? | Optional grouping with informational Lead. Manual status even at 100% progress. Completed Projects still allow Issue creation and edits. |
| Issue · Issues | title, number positive integer, projectId?, parentId? referencing Issue, assigneeMembershipId?, dueDate? | Unique immutable number within W. Display current prefix plus number. A child has independent work fields and Labels. Only its Project must follow its parent within W. |

```mermaid
erDiagram
    Workspace ||--o{ Project : contains
    Workspace ||--o{ Issue : contains
    User ||--o{ Project : created
    User ||--o{ Issue : created
    WorkspaceMembership o|--o{ Project : leads
    WorkspaceMembership o|--o{ Issue : handles
    Project o|--o{ Issue : groups
    Issue o|--o{ Issue : parents
    WorkflowStatus ||--o{ Project : classifies
    WorkflowStatus ||--o{ Issue : classifies
```

### Workflows and Labels

| Entity and owner | Fields | Scope and behavior |
|---|---|---|
| Workflow · Workflows | W, kind enum (Issue or Project), defaultStatusId referencing WorkflowStatus | Unique W and kind. Exactly two per Workspace, each with one configurable default. Retain with tenant. |
| WorkflowStatus · Workflows | W, workflowId, name, category enum, position integer, color? | Unique name per workflow. Reorder within category. Replacement rules apply before removal. |
| Label · Labels | W, name, color? | Unique name per Workspace. Optional catalog. Detach on deletion. |
| IssueLabel · Issues | W, issueId, labelId together as primary key | One link per scoped pair. Attach or detach without deleting either endpoint. Preserve associations through ordinary archive. |

```mermaid
erDiagram
    Workspace ||--|{ Workflow : provides
    Workspace ||--o{ WorkflowStatus : scopes
    Workflow ||--|{ WorkflowStatus : defines
    Workflow o|--|| WorkflowStatus : defaultsTo
    Workspace ||--o{ Label : defines
    Workspace ||--o{ IssueLabel : scopes
    Issue ||--o{ IssueLabel : carries
    Label ||--o{ IssueLabel : tags
```

The Workspace status edge denotes direct scope. Through both workflows there are at least ten statuses. A status can default only its own workflow.

### User and view preferences

**ViewPreferences** belongs to View Preferences. Fields are userId, context enum (Workspace, Project, Personal Space), viewKey code, workspaceId?, projectId?, configuration (validated JSONB) and Times. One private record per User and concrete view context. Save layout, filters, grouping, sort and visible properties. Validate shape and supported values on write and recheck referenced resources on use. Reset, schema evolution and cleanup remain open. UserPreferences above holds global settings only.

```mermaid
erDiagram
    User ||--o| UserPreferences : configures
    User ||--o{ ViewPreferences : owns
    Workspace o|--o{ ViewPreferences : scopes
    Project o|--o{ ViewPreferences : scopes
```

## Tenant boundaries and integrity

The server derives the actor from verified identity. For ordinary reads and writes require a live Workspace and unended membership with current grants. Roles take effect immediately. No private Project or Issue ACL exists. Invitations and recovery use narrowly authorized paths. An identifier, creator reference, Lead designation or saved filter never grants access.

| Invariant | Database protection | Application and transaction responsibility |
|---|---|---|
| One Owner | Partial uniqueness on W for unended Owner rows caps the count at one | Serialize creation, role changes, departure, account deletion, transfer and restoration against Workspace state. Require exactly one eligible Owner before committing active state. Reject ordinary Owner grants or departure. |
| One current tenure | Partial uniqueness on W and User where endedAt is absent, single required role | Recheck invitation and tenure under lock. Never reopen a departed tenure. |
| Tenant references | Expose unique (W, id) targets and use composite foreign keys for every tenant link, including both transfer parties, invitations, hierarchy, defaults, preference targets and both Label endpoints | Scope every lookup and mutation. Reject tenant changes. User references are global. |
| Optional Project | Nullable projectId with scoped foreign key, W independently mandatory | Validate target state and permissions even for bulk moves. |
| Assignee and Lead | Nullable scoped membership references | Lock and verify active tenure on assignment and restore. Serialize termination with these writes and clear both kinds of reference. |
| One level | Scoped parent key and row check against self | Lock affected families. Target must be a root and incoming child must have no children. Reject cycles and grandchildren. |
| Matching Projects | Scoped Project and parent keys independently protect existence | Compare Project IDs with null-safe equality under the same locks. Two absent IDs match. A nullable composite key alone can skip this comparison. |
| Number allocation | Unique (W, number) across all lifecycle states, positive number and nonnegative counter checks | Advance only by atomic allocation. Never decrement, reseed from surviving Issues or release a committed number. |
| Correct workflow | Candidate composite keys carry W and kind through status to work record, fixing kind by record type. Default key includes W and workflow ID | Validate destination against the record's workflow, including global board moves. Allow any permitted transition. |
| Categories and defaults | Check category against locally constrained kind. Required scoped default reference can be deferred to commit for cyclic initialization | Serialize configuration edits. Require both workflows, one valid default each and at least one status in every required category at commit. |
| Names | Unique (workflowId, name) and (W, Label name) | Align validation with database comparison once case and whitespace rules are agreed. |
| Private views | Check Workspace context has W only, Project has W and Project, personal has neither. Separate unique keys per context on User and viewKey plus all required targets avoid null duplicates | Bind reads and upserts to actor, including Viewers. Verify access to scoped targets. |
| Issue dates | Row check startDate ≤ dueDate when both present | Validate edits and merged partial updates. Project date rules remain open. |
| Historical creator | Required User foreign keys restrict destructive removal | Set from actor and preserve across role changes, termination and rejoin. Resolve anonymization before purge. |
| Lifecycle | Separate nullable timestamps, retained keys and restrictive references | Authorize and serialize affected sets, preserve prior states and enforce recovery window. |

Ordinary CHECK constraints evaluate a row. They cannot establish minimum counts, active membership elsewhere or family consistency. Every writer including maintenance paths must participate in the transaction protocol. Consider deferred constraint triggers where independent writers require database enforcement.

## Transactions and concurrency

One application use case owns each atomic outcome below. Use one TypeORM transaction manager across module repositories and roll back all steps on failure. A conservative candidate is a shared Workspace guard for ordinary writes and an exclusive guard for access changes, structural edits and lifecycle operations. All competing writers must take compatible guards before checking state. Lock affected accounts and Workspaces in consistent ID order within each class, then dependent rows in deterministic order. Recheck grants and mutable predicates after waiting. For account deletion coordinate with ownership acquisition on the same account. Narrow locking only after race tests and contention measurements.

| Operation | Atomic outcome and competing writes |
|---|---|
| Create Workspace | Verify creator, insert Workspace, founding Owner, counter and both complete workflows including defaults. Validate before publishing. No Labels required. No partial tenant survives failure. |
| Transfer | After Owner reauthentication, persist offer in one transaction. Await acceptance outside it. In a second transaction lock tenant, offer and tenures. Check the 24-hour deadline and revalidate the intended recipient, current Owner and active state. The five-minute reauthentication limit applies at initiation (ISL-008, ARLS-009). Demote former Owner to Admin, promote recipient and close offer together. Reject stale acceptance after removal, deletion or competing transfer. |
| Accept invitation | Lock offer and coordinate with email and role changes. Require matching verified email, active tenant, usable offer and authorized role. Admin may invite Member or Viewer, only Owner may grant Admin. Create fresh membership and consume offer together. Concurrent acceptance cannot duplicate membership. |
| Leave or remove | Check hierarchy and Owner restrictions. End tenure and clear all matching Assignees and Leads including archived and recoverable work. Preserve authors and work. Concurrent assignment must finish before cleanup or see ended tenure. |
| Create Issue | Validate tenant, family, workflow and assignments. Atomically increment that Workspace counter and take the returned value for the insert in the same transaction. Competing creators serialize on the counter. Publish only after commit. A rolled-back tentative value was never allocated. Treat uniqueness collisions as integrity failures. |
| Move or convert | Serialize with child insertion, competing reparenting and Project deletion. Re-read source and destination families. Move root and every child together including moves to no Project. Conversion to child adopts destination Project. Promotion removes parent link. Reject independent conflicting child moves. |
| Complete parent | Offer to complete outstanding children before writing. Recheck family and statuses and apply agreed changes together. Never derive parent completion. Resolve ambiguous choices under DD-014. |
| Replace status | Serialize against new references, reorder and default changes. Require distinct valid replacement for in-use status. Migrate references and repair default before removal. Reject empty categories or unresolved historical references. |
| Change category | Warn before change, revalidate the warned state under workflow lock, check category coverage and update mapping and order together. Re-evaluate progress and personal queries. |
| Delete Label | Lock against attachment, detach every IssueLabel and remove Label together. Preserve Issues and unrelated links. Resolve historical retention before affected deletions. |
| Archive, delete or recover | Lock tenant and affected Project and Issue families against new links, moves and lifecycle changes. Re-read full set, check explicit choices, permissions and deadlines, then apply the lifecycle rules below as one unit. Reject stale choices. |

Use expected revisions where stale user edits could overwrite intervening changes. Retry transient serialization failures or deadlocks only by replaying a safe whole operation with fresh checks. Unknown commit outcomes require reconciliation before retry. Exact isolation, retries and request deduplication remain design work.

Keep network calls and human confirmation outside transactions. Dispatch invitation and identity email after commit. A delivery failure can leave durable state without notification. For scheduled tasks apply INFRA-015 bounded retries and deduplication. Durable handoff, exact mechanisms and delivery guarantees remain open. Never assume a database rollback can recall a message.

## Dates, reads and candidate indexes

Store instants with timezone-aware semantics and compare on a UTC timeline. Keep Issue Start/Due and Project Start/Target as calendar dates without midnight conversion. Compute today once per request from the current instant in the User's timezone, including daylight saving boundaries. Timezone changes must not shift saved calendar dates.

Start with primary and unique keys. The following are candidates for representative query plans, not a blanket index list. Apply authorization and visibility before grouping, counts and pagination. Use a consistent snapshot for related rows and totals.

| Read | Predicate and candidate access path |
|---|---|
| Tenant access | Probe active membership uniqueness for W and User. Consider User-first active lookup for listing authorized live Workspaces. |
| Issue lists and lookup | Filter W, optionally Project or no Project, then lifecycle and selected order. Evaluate W-led and W plus Project paths with a stable ID tie-breaker. Resolve current prefix within authorized scope and probe W plus number. Use UUID for stable links. |
| Families | Fetch parent by scoped key and children by W plus parentId. Reuse child existence probes for leaf tests. |
| Configuration | Read statuses by workflow, category and position. Look up Labels by scoped name. Use link key for Issue tags and evaluate reverse W, Label, Issue traversal for filtering and detachment. |
| My Issues | Start from current authorized memberships intersected with selected Workspaces. Join Assignee to the actor's current tenure for Assigned to me. Match creatorId to User for Created by me even after rejoin. Evaluate W plus assignee or creator paths separately. Include completed, canceled and undated work. Zero memberships yields no rows. |
| Today and Upcoming | Assigned only, excluding Completed and Canceled categories. Today matches start today or due on or before today. Upcoming matches either date in the future. Exclude undated Issues. Test separate assignment and date range paths if needed. Deduplicate within each view. Overlap policy open. |
| Project progress | Group by W and Project, join status category, exclude deleted and Canceled Issues, include archived leaves. Compute 100 × Completed eligible leaves / eligible leaves, or 0% when empty. Avoid multiplying rows through Labels. No automatic Project transition. DD-011 limits final leaf predicate. |
| History | Hide archived work by default and provide separate archived My Issues. Exclude soft-deleted records from ordinary results and search. Keep accessible Issues of archived Projects. Evaluate scoped partial indexes for active lists or deletion-time ranges for authorized recovery if selective. |
| Search and views | Use PostgreSQL within current Workspace or authorized personal subset. Compare exact identifier lookup with native text search for approved fields. Consider GIN only for demonstrated text workloads. Combine values within a filter by OR and filters by AND. Use bounded pages with deterministic tie-breaker. Evaluate cursor traversal against actual sorts and null behavior. |

Workspace status boards use concrete statuses. Global boards group by system category and require a destination in the original Workspace workflow. Priority, Assignee and Project grouping use original fields. Verify plans with realistic tenant skew, filter combinations and write costs before adding indexes, cached progress or external search.

## Lifecycle and retention

- **Archive** keeps work readable and requires unarchive before editing. Archive only the Project itself. Archive a parent with its children. Preserve independently archived timestamps. Unarchive reverses archive only. Child propagation and unarchive grants remain open.
- **Soft deletion** records deletedAt without erasing archivedAt. Project deletion requires choosing between deleting associated Issues and detaching them as projectless families. Parent deletion requires choosing between deleting children and retaining them as independent roots. Never apply a universal delete cascade.
- **Workspace deletion** requires Owner reauthentication and explicit confirmation. A tenant-level visibility gate can preserve memberships and data without rewriting individual deletion clocks. Restore eligible memberships and data while preserving earlier departures, account terminations and independent lifecycle states. Resolve unavailable Owners, deleted accounts and pending offers before affected restores.
- **Recovery** permits restoration within 30 days for Workspaces (Owner), Projects (Owner or Admin) and Issues (Owner, Admin or Member). Check the applicable deletion instant and authority at execution. Preserve archived state on restore. Validate related targets, hierarchy, statuses and membership eligibility before exposure. Do not infer automatic purge at expiry.
- **Cascade evidence** may require a scoped operation UUID, cause, prior links and prior timestamps per affected record. Distinguish pre-existing states from changes caused by that operation. Never blindly clear descendant timestamps or overwrite subsequent moves. Resolve detached link recovery, independent child restoration, overlapping deadlines and unavailable targets before implementing those paths.
- **Accounts** have an independently approved 30-day recovery window (ISL-011–014). Revoke sessions, end memberships, clear assignments and leads and preserve authorship. Require protected recovery, login and fresh invitations. Reserve email until expiry and applicable disposal. Proof, anonymization, audit retention and disposal mechanics remain open.

## Migration and recovery

1. Review explicit TypeORM migrations alongside application compatibility and rollback plans. Disable production synchronization. Check generated operations for drops, implicit conversions, locks, UUID generation prerequisites and accidental cascades. Record preflight counts, uniqueness, orphan checks and restoration criteria.
2. Rehearse from both empty and representative prior versions in isolated PostgreSQL with synthetic or authorized sanitized fixtures. Protect production backups and restrict access. Preserve User IDs, email uniqueness, verification flags, credential and token hashes, token types and session state. Most initial timestamps lack zone information while invalidatedAt is zone-aware. Establish original timezone evidence before conversion and compare expiry and revocation behavior.
3. Expand additively, deploy compatible readers and writers, backfill in restartable batches and validate before enforcing required constraints. Never fabricate memberships for existing Users. Compare counts, key mappings and relationships, check Owner counts, defaults, counter history and cross-tenant rejection. Exercise concurrent acceptance, allocation, transfer, removal, moves and recovery with rollback injection. Retire old structures only after verification and compatibility review.
4. Before risky changes take a tested recoverable backup. Stop rollout on mismatch. Use compatible application rollback or reviewed forward repair. The initial down migration drops identity tables and cannot recover data. For destructive failure restore in isolation, reconcile subsequent writes and verify integrity and access before cutover. Reconcile counters against durable allocation evidence beyond the backup before reopening writes. A stale snapshot alone cannot guarantee non-reuse. Recovery evidence design remains open.
5. Exercise restores and measure against [NFR-DAT-001–006 and NFR-REC-001–002](../product/non-functional-requirements.md). RPO ≤ 24 hours and RTO ≤ 4 hours are targets awaiting evidence. Backup recovery and user-facing undelete serve different purposes.

## Requirements traceability and reconciliation

Read the [functional requirements](../product/functional-requirements.md), [domain model](../product/domain-model.md), [business rules](../product/business-rules.md) and [permission matrix](../product/roles-and-permissions.md) together. See the [deferred register](../product/deferred-decisions.md) for remaining questions.

| Trace | Settled here | Still open |
|---|---|---|
| FR-IAM, FR-USR, BR-AUTH, INV-010 | DA-015 and RDM-002 preserve authorship through tenure changes. RDM-009 separates typed settings. | DD-001–004 and DD-023. Security Architecture owns credential, session, token and recovery mechanics. Account erasure remains distinct from departure. |
| WS-001–009, BR-WS, AUTHZ-001–010, INV-001–004 | RDM-001–004 settle ownership source, historical tenures, assignment targets and transfer persistence. | DD-005–009 offer policies, competing transfers, prefix collisions and old links, restore eligibility and limits. |
| ISS-017, BR-WS-011, INV-ISS-011 | DA-005–006 and RDM-006 settle DD-015 allocation, gaps and non-reuse. Sequential means allocation order within a tenant, without a gapless guarantee. | Imports and disaster recovery evidence. |
| PRJ, ISS, BR-PRJ, BR-ISS, BR-DEL, INV-005–006 and INV-009 | DA-007–009 and RDM-008/011 settle lifecycle separation, calendar dates and derived progress. | DD-010–014 and DD-022 including rounding, all-deleted children, canceled parent effects, archived Project attachments, completion choices, restore conflicts and purge. |
| DOM-CFG, BR-CFG, INV-007 | RDM-005/007 settle typed workflows and scoped references. | DD-016–017 seeds, normalization, cross-category replacement and historical configuration links. |
| PS, VW, BR-PS, INV-008 | DA-008/010/013 and RDM-010 settle DD-018 date representation, DD-019 preference storage and DD-021 search platform. | DD-018–021 timezone defaults, overlap, view keys, reset, ordering, cursor details, board conflicts, search fields and ranking. DD-024 requires measurements. DD-025 remains outside [MVP scope](../product/scope.md). |
