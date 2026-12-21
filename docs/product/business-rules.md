# Business rules

[Product guide](README.md)

Apply these rules with [Roles and permissions](roles-and-permissions.md) and the [Domain model](domain-model.md). See [Deferred decisions](deferred-decisions.md) for unsettled cases.

## Identity and account

| ID | Approved rule |
|---|---|
| BR-AUTH-001 | Registration is open to all users. |
| BR-AUTH-002 | Email verification is required before product access. |
| BR-AUTH-003 | Email/password authentication in MVP. OAuth later. |
| BR-AUTH-004 | Multiple independent sessions may coexist. |
| BR-AUTH-005 | MVP includes viewing and managing sessions. |
| BR-AUTH-006 | Logout ends only the current session. Separate Logout All is supported. |
| BR-AUTH-007 | Password change revokes other sessions and retains the current session. |
| BR-AUTH-008 | Password reset revokes all active sessions and requires login again. |
| BR-AUTH-009 | Email change requires reauthentication and verification of the new email. |
| BR-AUTH-010 | Account deletion is soft deletion with a 30-day recovery period (ISL-011). |
| BR-AUTH-011 | An account cannot be deleted while it owns active workspaces. Transfer ownership or delete those workspaces first. |
| BR-AUTH-012 | Two-factor authentication is post-MVP. |

**Derived security consequences**

Registration and recovery must prevent unauthenticated takeover of existing accounts. Terminated sessions cannot be used to refresh access. Sensitive credentials/tokens must not be logged. Sensitive changes require server authorization.

**Approved [identity lifecycle](../architecture/security-architecture.md) (SECARCH-001–004, ISL-001–014)**

- Verify email before password setup and activation. Resume pending registration through controlled resends. Apply ISL-003 password requirements and ISL-007 proof lifetimes.
- Access tokens last 15 minutes subject to live session checks. Sessions end at one hour inactive or 24 hours absolute, whichever comes first. Coordinate rotating refresh tokens across tabs and revoke the affected session on confirmed replay.
- Bind password reauthentication to the operation for at most five minutes. Password and email changes rotate current credentials and revoke other sessions. Verify the new address before switching, notify the old address and invalidate obsolete proofs. Reset ends all sessions and requires login.
- Deletion revokes all sessions, blocks ordinary login, ends memberships and clears assignments and leads while preserving authorship. Protected restoration requires subsequent login and new invitations. Release email only after recovery expires and applicable deletion or anonymization completes. A new account inherits nothing.

## Workspace and membership

| ID | Approved rule |
|---|---|
| BR-WS-001 | Invitations expire after 7 days (ARLS-008). Invitation role is selected when creating the invitation, subject to role hierarchy. |
| BR-WS-002 | Only an account with the matching verified email can accept an invitation. |
| BR-WS-003 | Invited users can join after registration without creating their own workspace. |
| BR-WS-004 | Removing a member preserves created data and historical authorship. |
| BR-WS-005 | On removal, clear that member's assignments from all workspace issues while preserving authorship. |
| BR-WS-006 | On removal, clear that member as Project Lead. |
| BR-WS-007 | Rejoining requires a new invitation. Old roles are not automatically restored. |
| BR-WS-008 | Transfer requests expire after 24 hours (ARLS-009). Ownership transfer requires reauthentication by current Owner and acceptance by new Owner. |
| BR-WS-009 | Workspace deletion requires reauthentication and explicit confirmation. |
| BR-WS-010 | Workspace restoration restores eligible previous memberships and data. Never revive departed or account-terminated memberships or independently deleted records. Block unresolved ownership cases (DD-008). |
| BR-WS-011 | Changing workspace prefix updates all displayed issue identifiers while retaining their allocated numbers. |
| BR-WS-012 | A user can exist in Personal Space with zero workspaces. |

**Derived consequences**

Transfer must never leave an active workspace with zero or multiple owners. Removing/leaving must prevent access and remove invalid active assignments. A returning user needs a fresh invitation and a new membership. DD-008 covers outstanding workspace recovery cases.

## Project and issue lifecycle

| ID | Approved rule |
|---|---|
| BR-PRJ-001 | Exclude Canceled issues from project progress. |
| BR-PRJ-002 | Only leaf issues (issues without sub-issues) count toward progress. |
| BR-PRJ-003 | Include archived eligible issues in progress. |
| BR-PRJ-004 | A project with no eligible issues has 0% progress. |
| BR-PRJ-005 | Archiving a project archives only the project. Its issues remain accessible. |
| BR-PRJ-006 | Archived entities can be viewed, but must be unarchived before editing. |
| BR-PRJ-007 | Completed projects still allow issue creation and editing. |
| BR-ISS-001 | Moving a parent to another project (or to no project) moves all its children together. |
| BR-ISS-002 | Archiving a parent archives all its sub-issues. |
| BR-ISS-003 | Converting an issue to a sub-issue or vice versa is MVP, subject to hierarchy constraints. |
| BR-ISS-004 | Issue Start Date must not be later than Due Date when both exist. |
| BR-DEL-001 | Soft-deleted workspaces, projects and issues can be restored within 30 days. |

**Derived progress formula**

100 × eligible Completed leaf issues / all eligible leaf issues, or 0 if denominator is zero. Eligibility follows status categories, includes archived records, and excludes soft-deleted records from ordinary active calculations. Rounding and how to treat a parent whose children were all soft-deleted remain open. Do not assume that canceled parent status cancels its children.

**Derived consequences**

Archive and soft deletion are different lifecycle states. Delete/restore must honor permissions, hierarchy and workspace scope. Detailed restoration and existing independently archived child behavior are deferred.

## Configuration

| ID | Approved rule |
|---|---|
| BR-CFG-001 | Every required system category must contain at least one status. |
| BR-CFG-002 | A separate configurable default status exists for new issues and new projects. |
| BR-CFG-003 | Deleting an in-use status requires selecting a replacement status. |
| BR-CFG-004 | Changing a status category is allowed after warning about consequences. |
| BR-CFG-005 | Status order is configurable within its system category. |
| BR-CFG-006 | Status names are unique within the respective workspace workflow. |
| BR-CFG-007 | Deleting a label detaches it from every associated issue. |
| BR-CFG-008 | Label names are unique within a workspace. |
| BR-CFG-009 | Each new workspace receives ready-to-use issue and project workflows. No mandatory labels. |
| BR-CFG-010 | Any workflow transition is allowed when the actor has the required permissions. |

**Derived consequences**

No deletion or reassignment may leave a required category empty. Defaults must always be valid. All replacement references must belong to the same workspace and correct workflow. A category change can alter progress/Today/Upcoming semantics. When deleting a default status, ensure a valid new default. Exact initial status names are not approved. See DD-016.

## Personal Space and data access

| ID | Approved rule |
|---|---|
| BR-PS-001 | Today and Upcoming contain only issues assigned to the current user. |
| BR-PS-002 | Today includes issues with Start Date today, Due Date today, or overdue Due Date. |
| BR-PS-003 | Completed and Canceled issues are excluded from Today and Upcoming but remain eligible for My Issues. |
| BR-PS-004 | Issues without dates are available in My Issues, not Today or Upcoming. |
| BR-PS-005 | Archived issues are hidden by default. My Issues supports separate archived views. |
| BR-PS-006 | Today and Upcoming are calculated in the user's personal timezone. |
| BR-PS-007 | Changing status on the global category-grouped board offers a destination status from the issue's own workspace workflow. |
| BR-PS-008 | No private projects or issues in MVP. Visibility follows workspace role. |
| BR-PS-009 | Personal view preferences are accessible only to their owner. |

**Derived consequences**

Soft-deleted entities are not shown in ordinary views or search. Today/Upcoming require current workspace access. Category, not customizable display name, defines Completed/Canceled.

## Cross-domain invariants

These are consolidated consequences of the approved rules, rather than new features.

- INV-001 — Workspace is the tenant and access boundary.
- INV-002 — Exactly one Owner per active workspace.
- INV-003 — Unique active membership and one role per user per workspace.
- INV-004 — All workspace-owned references must stay within their workspace.
- INV-005 — An issue may exist independently of a project.
- INV-006 — Parent-child nesting is limited to one level with matching workspace and project.
- INV-007 — Workflows retain required system categories and a valid default.
- INV-008 — Personal Space cannot elevate permissions.
- INV-009 — Workspace, project and issue soft deletion has a 30-day restoration period.
- INV-010 — Membership changes preserve created work and historical authorship.
