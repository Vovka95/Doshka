# Roles and permissions

[Product guide](README.md)

Workspace hierarchy is **Owner > Admin > Member > Viewer**. Each membership has one role. ✓ indicates a grant and — indicates no grant. The matrix is the base permission grant. Additional authorization rules restrict actor-target relationships, entity lifecycle, authentication and workspace context. Never rely on frontend visibility as authorization.

| Area / permission | Owner | Admin | Member | Viewer |
|---|:---:|:---:|:---:|:---:|
| Workspace — View workspace | ✓ | ✓ | ✓ | ✓ |
| Workspace — Edit workspace settings | ✓ | ✓ | — | — |
| Workspace — Delete workspace | ✓ | — | — | — |
| Workspace — Restore workspace | ✓ | — | — | — |
| Workspace — Transfer ownership | ✓ | — | — | — |
| Membership — View members | ✓ | ✓ | ✓ | ✓ |
| Membership — Invite members | ✓ | ✓ | — | — |
| Membership — Remove members | ✓ | ✓ | — | — |
| Membership — Change member roles | ✓ | ✓ | — | — |
| Membership — Manage invitations | ✓ | ✓ | — | — |
| Project — View projects | ✓ | ✓ | ✓ | ✓ |
| Project — Create projects | ✓ | ✓ | ✓ | — |
| Project — Edit projects | ✓ | ✓ | ✓ | — |
| Project — Archive projects | ✓ | ✓ | ✓ | — |
| Project — Delete projects | ✓ | ✓ | — | — |
| Project — Restore projects | ✓ | ✓ | — | — |
| Issue — View issues | ✓ | ✓ | ✓ | ✓ |
| Issue — Create issues | ✓ | ✓ | ✓ | — |
| Issue — Edit issues | ✓ | ✓ | ✓ | — |
| Issue — Assign issues | ✓ | ✓ | ✓ | — |
| Issue — Change issue status | ✓ | ✓ | ✓ | — |
| Issue — Move issues | ✓ | ✓ | ✓ | — |
| Issue — Archive issues | ✓ | ✓ | ✓ | — |
| Issue — Delete issues | ✓ | ✓ | ✓ | — |
| Issue — Restore issues | ✓ | ✓ | ✓ | — |
| Configuration — View workflow configuration | ✓ | ✓ | ✓ | ✓ |
| Configuration — Manage issue statuses | ✓ | ✓ | — | — |
| Configuration — Manage project statuses | ✓ | ✓ | — | — |
| Configuration — Manage labels | ✓ | ✓ | ✓ | — |
| Configuration — Change workspace prefix | ✓ | ✓ | — | — |

30 permission rows, excluding user-level actions. Restrictions listed below. Owner 30, Admin 27, Member 17, Viewer 5.

## Additional authorization

| ID | Approved rule |
|---|---|
| AUTHZ-001 | Admin can manage Member and Viewer only. Cannot manage other Admins or Owner. |
| AUTHZ-002 | Admin invites Member/Viewer only. Only Owner appoints Admin. |
| AUTHZ-003 | Previous Owner automatically becomes Admin after successful transfer. |
| AUTHZ-004 | Member can edit any issue in the workspace. |
| AUTHZ-005 | Member can delete any issue in the workspace. |
| AUTHZ-006 | Member can edit/archive any project in the workspace. |
| AUTHZ-007 | Project Lead is informational and gives no extra permissions. |
| AUTHZ-008 | Viewer can manage own profile, personal settings and view preferences. |
| AUTHZ-009 | New permissions take effect immediately when a membership role changes. |
| AUTHZ-010 | A user has one role per workspace. |

**Derived restrictions**

Admin cannot invite, promote or indirectly grant Admin privileges. Owner is not assigned via normal role management or invitations. Ownership is transferred through its dedicated flow. Personal actions also require current workspace permissions for affected shared entities. User-level actions (account, personal preferences) are not denied due to Viewer workspace role.

**Proposal (DD-012)** — Allow unarchive for roles granted archive. Restore applies to soft deletion and has its own matrix rows. See [Business rules](business-rules.md) for lifecycle and transfer conditions and [Deferred decisions](deferred-decisions.md) for open mappings.
