# Deferred decisions

[Product guide](README.md)

Resolve relevant open questions before implementing the affected feature. Do not treat this list as approved feature expansion.

See [architecture](../architecture/README.md) for decision definitions. Open rows give existing constraints for context. Partially Resolved rows identify approved parts of the original question. The final column suggests when to revisit the remaining work.

| ID | Area | Status | Approved scope or constraint | Remaining question | Review phase |
|---|---|---|---|---|---|
| DD-001 | Identity | Partially Resolved | ISL-001–002, ISL-007 require email proof before password setup, neutral controlled resumption and 24-hour proof. | Pending cleanup, proof stages and resend schedule. | Identity design |
| DD-002 | Auth/session | Partially Resolved | SECARCH-001–004, ISL-004–006, ISL-008–010 require live checks, 15-minute access, 1-hour idle and 24-hour absolute expiry, coordinated refresh rotation, confirmed replay revocation and operation-bound password checks valid at most 5 minutes. | Tab protocol, activity signals, race classification, lost responses, delayed completion and additional challenge triggers. | Session implementation |
| DD-003 | Account | Partially Resolved | ISL-011–014 and DA-015 require 30-day recovery, session revocation, membership termination, cleared assignments and leads, preserved authorship, protected restoration then login and new invitations. Email release requires expiry and completed disposal. | Recovery proof and lifetime, credential restoration, anonymization and purge mechanics. | Recovery design |
| DD-004 | Security | Partially Resolved | ISL-003, ISL-007 and SECARCH-005, SECARCH-011–012 set password policy, hashing, single-use proofs (registration 24 hours, reset and email change 30 minutes) and abuse controls. | Rate thresholds, challenge mechanics and delivery controls. | Security implementation |
| DD-005 | Invitations | Partially Resolved | ARLS-008 requires 7-day expiry, matching verified email, controlled resends and role checks. | Resend details, duplicates, repeat acceptance, revoke, decline and pending offers after role, email or workspace changes. | Invitation design |
| DD-006 | Ownership | Partially Resolved | ARLS-009, ISL-008 and RDM-004 require 24-hour expiry, Owner reauthentication at initiation, persisted request and revalidation at acceptance by the intended active member. | Additional eligibility, cancellation, competing transfers, deletion races and confirmation UX. | Transfer design |
| DD-007 | Workspace | Open | BR-WS-011 and ARE-001 distinguish changing display prefixes from stable UUIDs and numbers. | Prefix allowed format/length, whether uniqueness spans multiple workspaces, handling collisions and prior identifier links after prefix changes. | Workspace design |
| DD-008 | Workspace restoration | Partially Resolved | BR-WS-010, RDM-001–002 and ISL-013 preserve eligible memberships only. Never revive departed or account-terminated memberships or independently deleted records. | Remaining eligibility, pending invitations and unavailable or deleted Owner scenarios. Block affected restores until resolved. | Recovery design |
| DD-009 | Limits | Partially Resolved | NFR-SCL-001 defines planning targets only. API-013 requires strict validation. | Whether to impose hard limits and what field constraints apply. | Feature validation design |
| DD-010 | Projects | Partially Resolved | DA-008–009 specify calendar dates and derived progress. | Name/description format, rich text vs Markdown representation, optional icon/color, exact date validation and progress rounding. | Project design |
| DD-011 | Progress | Open | DA-009 applies the approved eligible-leaf formula. | Whether a parent with all children deleted becomes a leaf. Canceled parent with otherwise eligible children. Precise eligibility under cascade/restore. | Progress design |
| DD-012 | Archiving | Partially Resolved | RDM-008 and SECARCH-006 preserve distinct archive state and resource checks. Project archive leaves Issues accessible. | Whether new issues can be attached to archived projects. Restoration of independently archived sub-issues and parent/child unarchive behavior. Explicit unarchive permission mapping. | Archive design |
| DD-013 | Project deletion/restoration | Partially Resolved | RDM-008, RDM-011 preserve independent states and explicit delete-or-keep choices. | Recovering issue associations if issues were kept standalone, restore semantics for cascaded deletes, conflicts and original parent/project unavailability. | Recovery design |
| DD-014 | Issue completion/deletion | Partially Resolved | RDM-011 preserves explicit child choices. Parent completion remains manual. | Exact handling of declined "complete children" prompt, completion category with multiple statuses, restoring parents and independently deleted children. | Issue design |
| DD-015 | Identifier allocation | Partially Resolved | DA-001, DA-005–006 and RDM-006 require stable UUIDs, atomic per-workspace IssueCounter, database uniqueness, no reuse and permitted gaps. | Import rules, contention handling and recovery verification. | Persistence implementation |
| DD-016 | Defaults | Open | RDM-005 and BR-CFG-001–002 require distinct typed workflows with populated categories and valid defaults. | Exact default workflow status names, order, colors and selected defaults. See illustrative workflows below. | Workflow setup design |
| DD-017 | Configuration | Partially Resolved | RDM-005, RDM-007 and BR-CFG-003–008 require scoped replacements, category-change warnings, unique names and label detachment. | Normalization, cross-category replacement choices, historical references and label restoration. | Configuration design |
| DD-018 | Personal Space | Partially Resolved | DA-008 sets calendar dates, UTC instants and personal timezone calculations. | Today/Upcoming overlap and timezone default and change behavior. | Personal Space design |
| DD-019 | Views | Partially Resolved | RDM-009–010 separate typed user settings from private validated JSONB view settings. API-008–010 and ARE-006, ARE-008 define filtering, cursor paging and group continuation. | Supported properties, tie-break fields, null grouping, exact limits, cursor implementation, group contracts, preference keys and reset. | View contract design |
| DD-020 | Board | Partially Resolved | ARE-002, ARE-008 and FA-011 preserve original Issue mutations, scoped group pages and cache isolation. | Destination UX, non-status dragging (uncommitted), concurrency and rollback interactions. | Board interaction design |
| DD-021 | Search | Partially Resolved | DA-013 selects PostgreSQL. API-008 bounds retrieval and ARLS-005 restricts personal scope. | Entities, fields, matching, ranking, cursor details, limits and performance measurement. | Search design and testing |
| DD-022 | Lifecycle | Partially Resolved | BR-DEL-001 and ISL-011 independently set 30-day recovery windows. RDM-008, RDM-011 distinguish lifecycle states. INFRA-015 governs scheduled work. | Purge timing and mechanics, security and audit retention, outstanding permissions and cascade recovery. | Lifecycle implementation |
| DD-023 | Product preferences | Open | RDM-009 specifies typed UserPreferences. English only in MVP. | Theme options/default, locale fallback and language-selection UI while English is the only supported language. | Preferences design |
| DD-024 | NFR measurement | Partially Resolved | INFRA-012–014 set recovery targets, health checks, Sentry and external uptime monitoring. | Load-test dataset/workload, cold starts, metric collection, availability definition, recovery drill and accessibility testing plan. | Quality and operations |
| DD-025 | Future features | Post-MVP | Outside current scope. No delivery commitment. | Custom roles, teams, saved views, cycles, calendar, time tracking, notifications, wiki, integrations and other post-MVP features require separate discovery. | Post-MVP discovery |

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
