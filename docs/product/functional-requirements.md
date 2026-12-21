# Functional requirements

[Product guide](README.md)

All entries are approved for MVP. Each is a capability, not a claim that it has been built. Apply [Roles and permissions](roles-and-permissions.md) to every capability. Resolve supporting IDs in [Business rules](business-rules.md), [Domain model](domain-model.md), [MVP scope](scope.md) and [Non-functional requirements](non-functional-requirements.md).

## Identity and access

| ID | Requirement | Main supporting rules / domain |
|---|---|---|
| FR-IAM-001 | User registration | BR-AUTH-001–003 |
| FR-IAM-002 | Email verification | BR-AUTH-002 |
| FR-IAM-003 | Login | BR-AUTH-002–004 |
| FR-IAM-004 | Password recovery | BR-AUTH-008 |
| FR-IAM-005 | Change password | BR-AUTH-007 |
| FR-IAM-006 | Change email | BR-AUTH-009 |
| FR-IAM-007 | Session management | BR-AUTH-004–005 |
| FR-IAM-008 | Logout current session | BR-AUTH-006 |
| FR-IAM-009 | Logout all sessions | BR-AUTH-006 |
| FR-IAM-010 | Account deletion and restoration | BR-AUTH-010–011 |

## User preferences

| ID | Requirement | Main supporting rules / domain |
|---|---|---|
| FR-USR-001 | Profile management | AUTHZ-008 |
| FR-USR-002 | Theme preferences | AUTHZ-008 |
| FR-USR-003 | Language preferences (English-only MVP, future-ready) | NFR-LOC-001 |
| FR-USR-004 | Timezone preferences | BR-PS-006 |

## Workspaces

| ID | Requirement | Main supporting rules / domain |
|---|---|---|
| FR-WS-001 | Create workspace | WS-001–002, BR-CFG-009 |
| FR-WS-002 | View and switch workspaces | WS-008–009, BR-WS-012 |
| FR-WS-003 | Edit workspace settings | Permissions |
| FR-WS-004 | Configure workspace prefix | WS-007, BR-WS-011 |
| FR-WS-005 | Transfer ownership | BR-WS-008, AUTHZ-003 |
| FR-WS-006 | Delete workspace | WS-006, BR-WS-009, BR-DEL-001 |
| FR-WS-007 | Restore workspace | BR-WS-010, BR-DEL-001 |

## Membership

| ID | Requirement | Main supporting rules / domain |
|---|---|---|
| FR-MEM-001 | View workspace members | Permissions |
| FR-MEM-002 | Invite users by email | BR-WS-001–002, AUTHZ-002 |
| FR-MEM-003 | Accept or decline invitation | BR-WS-002–003 |
| FR-MEM-004 | Manage invitations | BR-WS-001, AUTHZ-001–002 |
| FR-MEM-005 | Change member roles | AUTHZ-001, AUTHZ-009–010 |
| FR-MEM-006 | Remove workspace members | BR-WS-004–007, AUTHZ-001 |
| FR-MEM-007 | Leave workspace | WS-005, BR-WS-012 |

## Projects

| ID | Requirement | Main supporting rules / domain |
|---|---|---|
| FR-PRJ-001 | Create project | PRJ-001–005 |
| FR-PRJ-002 | View projects | WS-009, BR-PS-008 |
| FR-PRJ-003 | Edit project | PRJ-001–005, PRJ-011, AUTHZ-006 |
| FR-PRJ-004 | Manage project status and priority | PRJ-003–004, BR-CFG-010 |
| FR-PRJ-005 | Assign project lead | PRJ-001, BR-WS-006 |
| FR-PRJ-006 | Manage project dates | PRJ-005 |
| FR-PRJ-007 | Calculate project progress | PRJ-006–007, BR-PRJ-001–004 |
| FR-PRJ-008 | Archive and unarchive project | PRJ-012, BR-PRJ-005–006 |
| FR-PRJ-009 | Delete project | PRJ-008–009, BR-DEL-001 |
| FR-PRJ-010 | Restore project | PRJ-008, BR-DEL-001 |

## Issues

| ID | Requirement | Main supporting rules / domain |
|---|---|---|
| FR-ISS-001 | Create issue | ISS-001–004, ISS-017 |
| FR-ISS-002 | View issue | BR-PS-008 |
| FR-ISS-003 | Edit issue | ISS-002–004, AUTHZ-004 |
| FR-ISS-004 | Generate issue identifier | ISS-017, BR-WS-011 |
| FR-ISS-005 | Manage issue status | DOM-CFG-001–004, BR-CFG-010 |
| FR-ISS-006 | Manage issue priority | DOM-CFG-009 |
| FR-ISS-007 | Manage issue assignee | ISS-002, BR-WS-005 |
| FR-ISS-008 | Manage issue labels | DOM-CFG-010, BR-CFG-007 |
| FR-ISS-009 | Manage issue dates | ISS-004, BR-ISS-004 |
| FR-ISS-010 | Associate issue with project | ISS-007, ISS-014 |
| FR-ISS-011 | Move issue between projects | ISS-014, BR-ISS-001 |
| FR-ISS-012 | Create sub-issue | ISS-005–008 |
| FR-ISS-013 | Convert issue and sub-issue | BR-ISS-003, ISS-006–007 |
| FR-ISS-014 | Complete parent issue | ISS-009–010 |
| FR-ISS-015 | Archive and unarchive issue | ISS-013, BR-ISS-002, BR-PRJ-006 |
| FR-ISS-016 | Delete issue | ISS-011–012, BR-DEL-001, AUTHZ-005 |
| FR-ISS-017 | Restore issue | ISS-011, BR-DEL-001 |

## Configuration

| ID | Requirement | Main supporting rules / domain |
|---|---|---|
| FR-CFG-001 | Initialize default workflows | BR-CFG-001–002, BR-CFG-009 |
| FR-CFG-002 | Manage issue statuses | DOM-CFG-001–005, BR-CFG-001–006 |
| FR-CFG-003 | Manage project statuses | DOM-CFG-006–008, BR-CFG-001–006 |
| FR-CFG-004 | Configure default statuses | BR-CFG-002 |
| FR-CFG-005 | Reorder statuses | BR-CFG-005 |
| FR-CFG-006 | Change status category | BR-CFG-001, BR-CFG-004 |
| FR-CFG-007 | Delete and replace statuses | BR-CFG-001–003 |
| FR-CFG-008 | Manage labels | BR-CFG-007–009 |

## Personal Space

| ID | Requirement | Main supporting rules / domain |
|---|---|---|
| FR-PS-001 | Personal dashboard | PS-001–005 |
| FR-PS-002 | Assigned to me | PS-001–002 |
| FR-PS-003 | Created by me | PS-001–002 |
| FR-PS-004 | Today view | BR-PS-001–006 |
| FR-PS-005 | Upcoming view | PS-004, BR-PS-001–006 |
| FR-PS-006 | Filter by workspace | PS-006 |
| FR-PS-007 | View archived personal issues | BR-PS-005 |

## Views and search

| ID | Requirement | Main supporting rules / domain |
|---|---|---|
| FR-VW-001 | List view | VW-001 |
| FR-VW-002 | Board view | VW-001, VW-003, VW-009 |
| FR-VW-003 | Issue filtering | VW-002 |
| FR-VW-004 | Issue sorting | Scope, VW-005 |
| FR-VW-005 | Issue grouping | VW-003, VW-009 |
| FR-VW-006 | Configure visible properties | VW-004 |
| FR-VW-007 | Persist personal view preferences | VW-005, BR-PS-009 |
| FR-VW-008 | Workspace search | VW-007, BR-PS-008 |
| FR-VW-009 | Personal issue search | VW-007, PS-002 |
| FR-VW-010 | Drag and drop status transitions | VW-008–009, BR-PS-007, BR-CFG-010 |

Catalog totals: IAM 10, USR 4, WS 7, MEM 7, PRJ 10, ISS 17, CFG 8, PS 7, VW 10 = 80. The supporting-rule references are editorial traceability, not extra requirements. Acceptance criteria and API contracts are developed per feature using this baseline.
