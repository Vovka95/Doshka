# Task lifecycle

[Development guide](README.md) · [Specifications](task-specifications.md) · [Integration criteria](code-review-and-release.md)

These statuses track development work. Product issue behavior remains governed by the [product specification](../product/README.md).

### TLO-001 — Task Hierarchy

Group related outcomes into functional blocks or Epics. Use Issues for deliverable work and Sub-issues only when separate tracking clarifies ownership, dependencies or verification.

### TLO-002 — Task Statuses

Move from Backlog (candidate) to Ready (clear enough to plan), In Progress (active work), In Review (evidence ready) and Done (integrated work or an owner-accepted standalone read-only investigation under TLO-008). Return corrections to In Progress. Mark a stalled task Blocked with a status or indicator, record the dependency and resume at the appropriate stage when it clears.

### TLO-003 — Task Granularity

Choose one coherent change with an independently checkable result. If success requires unrelated acceptance criteria, separate the work to keep review focused.

### TLO-004 — Cross-stack Tasks

Keep a small API and UI change together when one behavior verifies both. Split complex, independently deliverable increments into linked tasks with explicit contract dependencies so each can integrate safely.

### TLO-005 — Task Dependencies

Record blockers in the issue and complete prerequisites before dependent functionality. For example, settle access rules before implementing a view that exposes data.

### TLO-006 — Task Prioritization

Weigh security and data integrity exposure, technical prerequisites, product value and implementation complexity. Surface a prerequisite that unlocks several outcomes when comparing equally valuable tasks.

### TLO-007 — Task-to-Branch Mapping

Except for standalone read-only investigations under TLO-008, use one short-lived branch per coherent task from dev. Include the identifier in branch names, PRs and related commits where appropriate for traceability. For example, a fictional fix might use `fix/DOS-123-view-preferences`. Follow the [contribution guide](../../CONTRIBUTING.md).

### TLO-008 — Task Completion

For implementation tasks, including documentation changes, mark Done only after the applicable Definition of Done, passing required development checks and merge into dev. Track Production release separately so the tracker distinguishes integrated work from deployed functionality.

A standalone read-only investigation that makes no repository changes may reach Done without a task branch, commits, a PR or a merge into dev when all five conditions hold.

- The investigation meets its acceptance criteria.
- Identifiable evidence supports the findings.
- The report documents limitations, assumptions and unresolved questions.
- Independent read-only review is complete when required by [CRD-001](code-review-and-release.md#crd-001--independent-ai-code-review).
- The owner explicitly accepts the investigation result.

Acceptance does not authorize subsequent implementation. Any repository change requires explicit owner approval of an implementation plan and follows the usual review and integration requirements.

### TLO-009 — Technical Debt Tracking

Track refactoring and technical debt as separate issues with impact, risks and dependencies. Link related findings to keep unrelated cleanup outside the active change.

### TLO-010 — Task Tracker Maintenance

The owner alone organizes tasks, prioritizes the backlog and updates statuses. The agent may suggest changes in chat. Manual transfer keeps the owner in control of the task record.
