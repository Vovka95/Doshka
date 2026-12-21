# Domain model

[Product guide](README.md)

See [Business rules](business-rules.md) for operational rules and [Deferred decisions](deferred-decisions.md) for open details. Invariant IDs follow the source order.

For persistence see [RDM-001–011](../architecture/data-architecture.md). The Owner membership alone represents ownership. Rejoining creates a new membership. Assignee and Lead reference active same-workspace memberships. Shared Workflow and WorkflowStatus distinguish Issue and Project workflows. Separate archivedAt and deletedAt preserve lifecycle distinctions. Typed UserPreferences are distinct from validated JSONB ViewPreferences per user and context. Physical layouts remain provisional.

## Workspace and membership

| ID | Approved decision |
|---|---|
| WS-001 | A newly registered user creates a workspace through onboarding. An invited user may join directly (BR-WS-003). |
| WS-002 | An active workspace has exactly one Owner. |
| WS-003 | The Owner can transfer ownership to another member. |
| WS-004 | Invitations are sent via email. |
| WS-005 | Members can leave. The Owner must first transfer ownership or delete the workspace. |
| WS-006 | Workspaces are soft-deleted with restoration support. |
| WS-007 | Each workspace has a configurable prefix used in its sequential issue identifiers. |
| WS-008 | Workspaces are private and invitation-only. |
| WS-009 | All workspace projects are visible to its members, subject to their workspace permissions. |

Conceptual relationships (not a database schema): User ↔ Workspace through Membership. Each membership has one role. Workspace has projects, issues, invitations, labels and separate issue/project workflows. Users may belong to multiple workspaces. A workspace may have no projects. Ownership is an invariant of membership, not an independent second role.

**Derived invariants**

- INV-WS-001 — Exactly one Owner per active workspace.
- INV-WS-002 — The Owner is a member.
- INV-WS-003 — A user has at most one active membership in a workspace.
- INV-WS-004 — Membership determines the user's workspace role.
- INV-WS-005 — Owner cannot simply leave without resolving ownership.
- INV-WS-006 — Each project belongs to precisely one workspace.
- INV-WS-007 — Each issue belongs to precisely one workspace, even with no project.
- INV-WS-008 — An issue's optional project belongs to the same workspace.
- INV-WS-009 — Ordinary workspace access requires an active authorized membership. Deletion/restore and invitation flows require their explicit limited authorization paths.

## Project

| ID | Approved decision |
|---|---|
| PRJ-001 | Project Lead is optional and is a workspace member. |
| PRJ-002 | There are no independent project memberships. |
| PRJ-003 | Project statuses are configurable at workspace level. |
| PRJ-004 | Projects have their own priority. |
| PRJ-005 | Start Date and Target Date are optional. |
| PRJ-006 | Project progress is computed from completed issues (see BR-PRJ). |
| PRJ-007 | 100% progress does not automatically change the project status. |
| PRJ-008 | Project deletion is soft deletion with restoration. |
| PRJ-009 | On deletion, the actor chooses to delete associated issues or keep them without a project. |
| PRJ-010 | Projects do not have their own issue identifier prefix. |
| PRJ-011 | Project description supports Markdown or rich text. Exact representation is deferred. |
| PRJ-012 | Projects can be archived and unarchived. |

**Derived invariants**

- INV-PRJ-001 — One workspace.
- INV-PRJ-002 — Optional lead is a current member.
- INV-PRJ-003 — Status comes from that workspace's project workflow.
- INV-PRJ-004 — An empty project is valid.
- INV-PRJ-005 — Associated issues belong to that workspace.
- INV-PRJ-006 — Progress is derived rather than arbitrarily edited.
- INV-PRJ-007 — Completion status is manual.
- INV-PRJ-008 — Archiving preserves data.
- INV-PRJ-009 — Deletion follows the explicit issue-handling choice.

Projects have stable UUIDs (DA-001). Proposed field layout includes name, description, optional lead, status, priority, dates, lifecycle and timestamps. Optional icon/color and exact field validation are not finalized.

## Issue

| ID | Approved decision |
|---|---|
| ISS-001 | The product term is Issue (not Task). |
| ISS-002 | An Issue has at most one optional Assignee, who is a current workspace member. |
| ISS-003 | Issue description supports Markdown or rich text. Representation is deferred. |
| ISS-004 | Start Date and Due Date are optional. |
| ISS-005 | A sub-issue is a regular Issue with a Parent Issue relationship. |
| ISS-006 | Only one level of nesting is permitted. |
| ISS-007 | A sub-issue inherits the parent's project, including no project. |
| ISS-008 | Sub-issues have their own status, priority, assignee, labels and due date. |
| ISS-009 | Parent completion is manual, not derived from child statuses. |
| ISS-010 | On completing a parent, offer to complete its outstanding sub-issues too. |
| ISS-011 | Issue deletion is soft deletion with restoration. |
| ISS-012 | On parent deletion, actor chooses to delete children or keep them as standalone issues. |
| ISS-013 | Issues support archiving and unarchiving. |
| ISS-014 | Issues can move between projects in the same workspace or become projectless. |
| ISS-015 | Issue duplication is post-MVP. |
| ISS-016 | A single Issue entity is used. Labels can represent issue types. |
| ISS-017 | Issue identifiers use sequential allocated numbers (gaps allowed) within a workspace, e.g. DSK-1, DSK-2. |

**Derived invariants**

- INV-ISS-001 — Exactly one workspace.
- INV-ISS-002 — Optional project.
- INV-ISS-003 — Project in same workspace.
- INV-ISS-004 — Optional current-member assignee.
- INV-ISS-005 — At most one parent.
- INV-ISS-006 — Same-workspace parent.
- INV-ISS-007 — Matching parent/child project.
- INV-ISS-008 — No grandchildren.
- INV-ISS-009 — No self-reference/cycles.
- INV-ISS-010 — No automatic parent completion.
- INV-ISS-011 — Unique allocated issue number per workspace.
- INV-ISS-012 — Statuses/labels from same workspace.

[Data Architecture](../architecture/data-architecture.md) distinguishes stable UUIDs from mutable display identifiers. Allocate atomically through a dedicated IssueCounter per workspace with database uniqueness. Never reuse allocated numbers (DA-001, DA-005–006, RDM-006). Prefix uniqueness and old links remain open (DD-007).

Under DA-008, Issue Start/Due and Project Start/Target are calendar dates. Timestamps represent UTC instants. Personal calculations use the user's timezone (DD-018).

## Configuration

| ID | Approved consolidated domain decision |
|---|---|
| DOM-CFG-001 | Issue workflow is configured at workspace level. |
| DOM-CFG-002 | Issue system categories: Backlog, Unstarted, Started, Completed, Canceled. |
| DOM-CFG-003 | Each custom issue status is assigned to one system category. |
| DOM-CFG-004 | New workspaces have a configurable ready-to-use issue workflow. |
| DOM-CFG-005 | No separate workflow per project in MVP. |
| DOM-CFG-006 | Project workflow is separately configured at workspace level. |
| DOM-CFG-007 | Project system categories: Backlog, Planned, Started, Completed, Canceled. |
| DOM-CFG-008 | Each custom project status is assigned to one project category. New workspaces have a ready-to-use project workflow. |
| DOM-CFG-009 | Shared fixed priority vocabulary: Urgent, High, Medium, Low, No Priority. |
| DOM-CFG-010 | Labels belong to a workspace, and an issue may have multiple labels. |
| DOM-CFG-011 | Label groups are post-MVP. |

Decision IDs have been namespaced DOM-CFG here to avoid conflicts with audit IDs. See BR-CFG for minimum categories, defaults, replacement, ordering and transitions.

## Personal Space

| ID | Approved decision |
|---|---|
| PS-001 | My Issues has separate Assigned to me and Created by me categories. |
| PS-002 | Read/edit only within the user's current workspace permissions. |
| PS-003 | Today includes relevant incomplete assigned issues scheduled for today or overdue (see BR-PS-001–006). |
| PS-004 | Upcoming includes incomplete assigned issues with a future Start Date or Due Date. |
| PS-005 | MVP has a standard dashboard, not a fully customizable dashboard builder. |
| PS-006 | The user may filter by one or several workspaces. |

**Derived invariants**

- INV-PS-001 — Personal Space is a user-level context.
- INV-PS-002 — No duplicate issue records.
- INV-PS-003 — Personal Space grants no additional access.
- INV-PS-004 — Lost workspace access removes those issues from personal results.
- INV-PS-005 — Changes affect the original authorized records.
- INV-PS-006 — Other users' unrelated issues are not exposed.

An issue created by the user but assigned to another person can still appear in Created by me if authorized.

## Views and filters

| ID | Approved decision |
|---|---|
| VW-001 | List and Board layouts for all core issue views. |
| VW-002 | Multiple values within the same filter combine using OR. Distinct filters combine using AND. |
| VW-003 | Board grouping by Status, Priority, Assignee and Project in MVP. |
| VW-004 | User chooses which issue properties are visible. |
| VW-005 | Personal view preferences persist independently for each context. |
| VW-006 | Named personal and shared Saved Views are post-MVP. |
| VW-007 | Search current workspace, or own authorized issues globally in Personal Space. |
| VW-008 | Board supports drag-and-drop status changes in MVP. |
| VW-009 | Global Personal Space groups status by system category. Workspace status grouping uses concrete workflow statuses. |

A context can be a workspace issue view, project issue view, or personal issue view. The exact filter types, preference keys, cursor details, page limits and grouping behavior for non-status dimensions are deferred to feature design.
