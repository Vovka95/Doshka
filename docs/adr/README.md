# Architecture Decision Records

These records explain why Doshka chose its architecture and when to review it. The [product baseline](../product/README.md) defines behavior and the [architecture guide](../architecture/README.md) links the authoritative constraints and repository evidence. Follow each record’s IDs into those documents. Dates indicate recording, not approval or deployment.

## Status and maintenance

- **Proposed** means awaiting review. **Accepted** identifies approved direction without asserting implementation. **Rejected** preserves a declined proposal. **Superseded** points to a later accepted replacement.
- For a significant decision, allocate the next unused ID and descriptive filename. Follow the existing section order, cite canonical IDs and evidence, distinguish alternatives from historical discussion and add a register row. Mark Accepted only after explicit approval.
- To replace an accepted decision, record the approved change in the canonical documentation and a new ADR. Link both records in both directions, mark the previous record Superseded and update the register. Preserve its ID and original reasoning.

## Reading the records

All sixteen records are Accepted. Rationale follows the cited constraints. Unless explicitly documented in the sources, causal explanations, consequences and review triggers are reconstructed analysis. Alternatives labeled reconstructed are comparisons only. Other alternatives describe documented limits or options without implying a historical vote. Review triggers confer no approval.

## Register

| Record | Decision | Source IDs |
|---|---|---|
| [ADR-001](ADR-001-modular-monolith.md) | Modular Monolith, Monorepo and Technology Stack | AP-001–003, AP-009–010, SA-001–004 |
| [ADR-002](ADR-002-backend-modularity.md) | Domain-oriented Backend Modules | AP-004, BA-001–012, BMB-001–007, BR-WS-004–006 |
| [ADR-003](ADR-003-frontend-state.md) | Feature-Sliced Frontend and State Management | AP-005, FA-001–015, FMB-001–008 |
| [ADR-004](ADR-004-workspace-isolation.md) | Shared Database and PostgreSQL Row-Level Security | SA-003, DA-002, DA-004, RDM-007, SECARCH-009, ARLS-001–006, ARLS-010 |
| [ADR-005](ADR-005-membership.md) | Workspace Authorization and Membership Model | SECARCH-006–008, ARLS-001–002, ARLS-007–009, RDM-001–004, BMB-003, AUTHZ-001–010 |
| [ADR-006](ADR-006-identity.md) | Identity, Registration and Account Lifecycle | SECARCH-005, SECARCH-010–012, ISL-001–003, ISL-007–014, BR-AUTH-010 |
| [ADR-007](ADR-007-sessions.md) | JWT, Session Management and Token Rotation | SECARCH-001–004, SECARCH-013, ISL-004–006, ISL-009–011, FR-IAM-007–009 |
| [ADR-008](ADR-008-issue-identifiers.md) | Workspace-scoped Issue Identifiers | DA-001, DA-005–006, DA-011, RDM-006, ARE-001, ISS-017, WS-007 |
| [ADR-009](ADR-009-workflows.md) | Configurable Workflow Persistence | RDM-005, RDM-007, DA-004, BMB-002, BR-CFG-001–005 |
| [ADR-010](ADR-010-lifecycle.md) | Archiving, Soft Delete and Historical Authorship | DA-007, DA-015, RDM-002–003, RDM-008, RDM-011, ISL-013, BR-DEL-001 |
| [ADR-011](ADR-011-issue-views.md) | Personal Space and Shared Issue Views | BMB-005–006, FA-010–011, FA-014, FMB-002–007, RDM-010, ARE-002–003, ARE-008, ARLS-005, VW-009 |
| [ADR-012](ADR-012-rest-contract.md) | REST API and OpenAPI Contract Generation | AP-006, API-001–014, ARE-001–008, FA-009 |
| [ADR-013](ADR-013-environments.md) | Infrastructure Providers and Environment Isolation | SA-006–008, INFRA-001–007, INFRA-009, NFR-SEC-011 |
| [ADR-014](ADR-014-releases.md) | Controlled Deployment and Database Migrations | INFRA-007–008, INFRA-010–011, DA-014, NFR-DAT-001–003 |
| [ADR-015](ADR-015-background-processing.md) | Background Processing Strategy | SA-005, INFRA-015, ARLS-006, ARLS-008–009, NFR-REL-001–004 |
| [ADR-016](ADR-016-recovery.md) | Observability, Backup and Recovery | SA-009, INFRA-012–014, NFR-REC-001–002, NFR-OBS-001–005, NFR-AVL-001 |

## Earlier deferrals

- [Security reconciliation](../architecture/security-architecture.md#traceability-and-reconciliation) records how ISL and ARLS narrow [DD-001–006 and DD-008](../product/deferred-decisions.md). BR-AUTH-010 and earlier account deferrals still describe retention as open. ISL-011 independently sets 30 days. Restoration cannot revive terminated Memberships.
- [Data reconciliation](../architecture/data-architecture.md#requirements-traceability-and-reconciliation) narrows DD-015 and AP-007 on allocation. Imports remain open.
- AP-006 and the system overview leave API details open that [API Architecture](../architecture/api-architecture.md) now specifies. Concrete routes, fields and limits still require design. Earlier security handoffs defer controls now specified by Security Architecture.
