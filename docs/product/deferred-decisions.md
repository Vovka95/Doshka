# Deferred decisions

[Product guide](README.md)

These are not blockers to product documentation, but answer the relevant ones before implementing the affected feature. Do not treat this list as approved feature expansion.

| ID | Area | Open decision |
|---|---|---|
| DD-001 | Identity | Exact repeated-registration and unverified-account lifecycle. Existing-account takeover must be prevented. |
| DD-002 | Auth/session | Session/token lifetimes, rotation/reuse handling, multi-tab behavior, revocation of already issued access tokens, and precise reauthentication rules. |
| DD-003 | Account | Account soft-delete retention, restoration proof, purge, historical authorship, session invalidation and email reuse. |
| DD-004 | Security | Password policy, token expiry and sensitive-operation rate limits. Exact mechanisms to be selected during design. |
| DD-005 | Invitations | Expiration, resend/revoke/decline and duplicate invitation handling. Pending invitations after role/email changes or workspace deletion. |
| DD-006 | Ownership | Transfer offer expiry/cancel, eligibility, concurrent transfer and deletion, exact confirmation UX. |
| DD-007 | Workspace | Prefix allowed format/length, whether uniqueness spans multiple workspaces, handling collisions and prior identifier links after prefix changes. |
| DD-008 | Workspace restoration | Eligibility of previous members, already departed/deleted accounts, pending invitations and ownership when the old account is deleted. |
| DD-009 | Limits | Hard capacity limits versus planning targets. Constraints for names, descriptions, labels, statuses, etc. |
| DD-010 | Projects | Name/description format, rich text vs Markdown representation, optional icon/color, exact date validation and progress rounding. |
| DD-011 | Progress | Whether a parent with all children deleted becomes a leaf. Canceled parent with otherwise eligible children. Precise eligibility under cascade/restore. |
| DD-012 | Archiving | Whether new issues can be attached to archived projects. Restoration of independently archived sub-issues and parent/child unarchive behavior. Explicit unarchive permission mapping. |
| DD-013 | Project deletion/restoration | Recovering issue associations if issues were kept standalone, restore semantics for cascaded deletes, conflicts and original parent/project unavailability. |
| DD-014 | Issue completion/deletion | Exact handling of declined "complete children" prompt, completion category with multiple statuses, restoring parents and independently deleted children. |
| DD-015 | Identifier allocation | Concurrency-safe per-workspace allocation, numbering gaps, reuse policy and imports. |
| DD-016 | Defaults | Exact default workflow status names, order, colors and selected defaults. See illustrative workflows below. |
| DD-017 | Configuration | Case/whitespace normalization for unique names. Category changes and replacement choice across categories. References in archived/deleted records. Label deletion/restoration details. |
| DD-018 | Personal Space | Today/Upcoming overlap when both rules match, timezone default/change behavior, exact date storage semantics. |
| DD-019 | Views | Filterable/sortable/display properties, stable ordering, null-value grouping, pagination, preference schema and reset behavior. |
| DD-020 | Board | Exact UX for one versus multiple destination statuses, non-status drag-and-drop (not committed), concurrency and rollback on rejected moves. |
| DD-021 | Search | Supported fields, query semantics, ranking, pagination and performance measurement. |
| DD-022 | Lifecycle | Time-based purge process after 30 days. Retention of audit/security records. Archived versus deleted entity permissions and recovery implementation. |
| DD-023 | Product preferences | Theme options/default, locale fallback and language-selection UI while English is the only supported language. |
| DD-024 | NFR measurement | Load-test dataset/workload, cold starts, metric collection, availability definition, recovery drill and accessibility testing plan. |
| DD-025 | Future features | Custom roles, teams, saved views, cycles, calendar, time tracking, notifications, wiki, integrations and other post-MVP features require separate discovery. |

DD-025 concerns later capabilities. See [MVP scope](scope.md) for the full list. DD-001–024 cover unresolved choices.

## Illustrative workflows (DD-016)

These names, sequences and defaults are proposals only. System categories are fixed by DOM-CFG-002 and DOM-CFG-007 in the [Domain model](domain-model.md).

- Issue — Backlog, Todo (default), In Progress, Done, Canceled
- Project — Backlog, Planned (default), In Progress, Completed, Canceled

## Related decisions

- DD-001–008 — [Business rules](business-rules.md) and [Roles and permissions](roles-and-permissions.md) for accounts, invitations and ownership.
- DD-009–017 and DD-022 — [Domain model](domain-model.md) and [Business rules](business-rules.md) for lifecycle, progress and configuration.
- DD-018–021 and DD-023 — [Functional requirements](functional-requirements.md) for personal views, search and preferences.
- DD-024 — [Non-functional requirements](non-functional-requirements.md) for workload assumptions and targets.
