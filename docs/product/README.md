# Doshka product baseline

Approved product target · Phase 3 reconciliation

These documents consolidate the product owner's decisions from `product-context.md`. They govern intended behavior. Implementation evidence, measurements and audit findings belong separately. This baseline makes no claim about delivery or remediation.

## Before feature work

1. Check the vision and scope. Locate the FR ID and follow its references to domain decisions, invariants and business rules.
2. Apply the permission matrix together with actor, target and lifecycle restrictions. Review quality targets and open questions before writing acceptance criteria.
3. Resolve relevant product questions with the owner. Record approved changes in the canonical document, preserve IDs and update references. Flag conflicts instead of inferring decisions from code.

## Document guide

- [Product vision](vision.md) — audience and purpose.
- [MVP scope](scope.md) — release boundary and later features.
- [Domain model](domain-model.md) — entities, relationships and invariants.
- [Business rules](business-rules.md) — canonical BR definitions and consequences.
- [Roles and permissions](roles-and-permissions.md) — workspace grants and AUTHZ restrictions.
- [Functional requirements](functional-requirements.md) — MVP capabilities and supporting IDs.
- [Non-functional requirements](non-functional-requirements.md) — engineering objectives and measurement caveats.
- [Glossary](glossary.md) — shared vocabulary.
- [Deferred decisions](deferred-decisions.md) — open questions and examples.

## Decision policy

Use [architecture](../architecture/README.md) for technical constraints and [ADRs](../adr/README.md) for rationale. The [decision register](deferred-decisions.md) separates approved refinements from outstanding questions. Audit findings describe implementation risks.

**Approved** decisions govern future behavior. Later approvals supersede earlier checklists. **Derived** statements follow from approved rules and add no scope. **Proposed** examples need confirmation. **Deferred** questions remain open, including some details of MVP features. Post-MVP features have no delivery commitment.

DOM-CFG identifies domain configuration, BR-CFG configuration rules and FR-CFG capabilities. Audit CFG identifiers remain separate. In ranges, the final number retains the first ID's prefix.
