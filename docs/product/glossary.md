# Glossary

[Product guide](README.md)

| Term | Meaning |
|---|---|
| User / Account | Individual authenticated identity with profile, settings and sessions. |
| Membership | Relationship between a user and a workspace that grants one role. |
| Workspace | Private, invitation-only collaboration/authorization boundary, identical capabilities for personal and shared use. |
| Owner | The one accountable workspace member with ownership-only actions. |
| Admin | Workspace administrator with constrained membership management. |
| Member | Workspace contributor with broad project/issue actions but no elevated configuration or ownership rights beyond the matrix. |
| Viewer | Read-only workspace member who can still manage personal settings. |
| Invitation | Email-bound offer to join a workspace with a specified role. |
| Project | Optional grouping of related issues in a workspace, with metadata and calculated progress. |
| Project Lead | Optional informational designation for a workspace member. |
| Issue | A manageable work item in a workspace, optionally linked to a project. |
| Parent Issue / Sub-issue | Same Issue entity with a one-level parent-child relationship. |
| Issue identifier | Workspace prefix plus allocated number. Human-readable identifier, not immutable internal identity. |
| System category | Stable semantic classification of a workflow status. Affects behavior across workspaces. |
| Status / Workflow | A workspace-customizable state and its ordered set of valid statuses. Issue and project workflows are separate. |
| Priority | Fixed urgency vocabulary independent of the workflow. |
| Label | Workspace-scoped customizable tag for issues. |
| Archive / Unarchive | Reversible non-destructive lifecycle state. Archived entities are viewable, not editable until unarchived. |
| Soft delete / Restore | Removal from ordinary active access with time-limited recovery, distinct from archiving. |
| Personal Space | User-specific, authorized cross-workspace views of own work. |
| My Issues | Assigned to me and Created by me, separate categories. |
| Today / Upcoming | Timezone-aware views of relevant incomplete assigned issues. |
| View preference | Personal layout, filters/display and related preferences saved per context. |
| Saved View | Named reusable view configuration, post-MVP. |
| RPO / RTO | Recovery Point Objective / Recovery Time Objective. |

An Issue can stand alone without a Project. A **leaf Issue** has no sub-issues. See [Domain model](domain-model.md) and [Business rules](business-rules.md) for hierarchy and progress rules.
