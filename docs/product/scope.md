# MVP scope

[Product guide](README.md)

Later approvals supersede earlier checklists. Issue grouping is in MVP. When grouping by status, workspace boards use concrete statuses and global Personal Space boards use system categories. Today and Upcoming are assignee-only. Issue is the canonical entity name.

| Area | MVP | Post-MVP / out of initial scope |
|---|---|---|
| Identity and account | Open signup, email verification, email/password login, password recovery/change, email change, session management, logout current/all, account deletion/restoration | OAuth, 2FA |
| User preferences | Profile, theme, timezone and localization-ready language preferences (English only initially) | Additional translations |
| Workspace | Create/edit/switch, invite, standard roles, settings, prefix, ownership transfer, leave, soft delete/restore | Custom roles, teams within workspace |
| Project | Create/view/edit, custom workflow statuses, priority, optional lead and dates, computed progress, archive/unarchive, soft delete/restore | Milestones |
| Issue | Create/view/edit, optionally projectless, one optional assignee, workspace-custom statuses, priority, labels, start/due dates, one-level sub-issues, conversion, moves, archive/unarchive, soft delete/restore | Comments, change history/activity UI, attachments, dependencies, recurring issues, duplication, label groups |
| Views/navigation | List and board, filtering, sorting, grouping by status/priority/assignee/project, configurable visible properties, personal context preferences, search, status drag-and-drop | Calendar, named saved personal/shared views |
| Personal Space | Global dashboard, Assigned to me, Created by me, Today, Upcoming, workspace filters, archived personal issue view | Global personal calendar, hourly scheduling, personal statistics |
| Planning/collaboration | Workspace membership and assignments | Cycles, notifications, inbox, time tracking, period reports |
| Knowledge | None | Workspace wiki, Markdown editor, nested pages, optional association to projects |
| Integrations/automation | None committed | Integrations, workflow automation |

The scope above reflects subsequent business-rule and functional-requirement decisions, not just the initial checklist. Technical foundations and security requirements are MVP even when not a user-facing feature. Post-MVP items are not scheduled commitments.

See [Functional requirements](functional-requirements.md), [Non-functional requirements](non-functional-requirements.md) and [Deferred decisions](deferred-decisions.md).
