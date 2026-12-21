# Backend testing

[Testing guide](README.md) · [Backend architecture](../architecture/backend-architecture.md) · [Business rules](../product/business-rules.md)

The following scenarios illustrate approved outcomes. Use the linked rules when extending the cases.

## Choose the boundary

**BTS-001 — Tooling.** Use Jest, NestJS Testing and Supertest to share assertions across isolated and application tests. Verify dependency compatibility, TypeScript transforms, module resolution and suite discovery in the repository before relying on them.

**BTS-002 — Units.** Exercise domain policies, calculations, complex validation and isolated application logic directly for precise failure diagnosis. Reject Start Date after Due Date and accept equality. For FR-PRJ-007 count only eligible leaves by status category. An archived Completed leaf and one active incomplete leaf yield 50% even with a Completed parent, a Canceled leaf and a soft-deleted leaf excluded. Expect 0% with no eligible leaves. Leave rounding and parents with only deleted children open.

**BTS-003 — Modules.** Compile real Nest modules with relevant providers to expose wiring errors. Exercise a parent move through the application entry point and check all children change project together, including a move to no project. Replace only justified boundaries such as mail. Use database tests for atomicity.

**BTS-004 — Persistence.** Apply migrations to disposable PostgreSQL with separate Migration and Runtime roles. Test actual [constraints](../architecture/data-architecture.md) directly, including unique active membership and Workspace-scoped references. Check rejected writes leave valid state. Also exercise domain enforcement of one-level nesting, matching Workspace and Project, and cycle rejection. Do not assume every invariant is a SQL constraint.

**BTS-005 — HTTP.** Send requests through a test Nest application with production-equivalent validation, guards, filters and serialization to catch bootstrap drift. Use isolated services only and close the application and pool afterward. Check malformed input (400), invalid date relationships (422), invalid authentication (401), forbidden known actions (403) and inaccessible private resources (404).

## Prove security at independent layers

**BTS-006 — Identity and sessions.** Follow the [security lifecycle](../architecture/security-architecture.md) across service, HTTP and persistence tests. A valid token alone cannot establish live authority.

- FR-IAM-001 and BR-AUTH-001–003 allow open registration. Require email verification before password setup and activation. Check resend, invalid, spent and expired proofs and attempts to take over an existing account.
- Check 15-minute access expiry, one hour idle and 24 hours absolute. Background refresh cannot prolong activity. Race refreshes for one successor. A loser cannot overwrite the winning cookie. Distinguish lost responses and races from confirmed replay, which revokes only the affected session.
- Reject revoked sessions immediately. Compare current logout with Logout All. Test operation-bound reauthentication within its five-minute maximum. Password and verified email changes rotate current credentials and revoke other sessions. Reset ends all sessions and requires login.
- Block deletion while owning active Workspaces. Verify protected account recovery within 30 days requires fresh login and new invitations. Old access must stay revoked.

**BTS-007 — Authorization.** Drive policy and API cases from all rows of the [permission matrix](../product/roles-and-permissions.md) across Owner, Admin, Member and Viewer. Vary actor, target, lifecycle and Workspace because a grant alone is insufficient. Repeat requests after demotion, removal and substitution of another tenant's ID.

- Admin may invite Member or Viewer, cannot appoint Admin or manage peers. Only Owner can initiate transfer after reauthentication. Require recipient acceptance before 24-hour expiry. Success leaves one Owner and makes the former Owner Admin.
- Require matching verified email and reject expired seven-day invitations. Removal clears assignments and Project leads while preserving work and authorship. Rejoining needs a fresh invitation without automatic role restoration.

**BTS-008 — RLS.** Dedicated PostgreSQL tests must prove isolation independently of HTTP guards. Verify the effective Runtime role lacks superuser, ownership bypass and BYPASSRLS privileges. Assert row security is active on covered tables. For example, inspect these values inside the test transaction with a real protected table substituted.

```sql
SELECT current_user, rolsuper, rolbypassrls,
       row_security_active('example_workspace_table'::regclass)
FROM pg_roles WHERE rolname = current_user;
```

Seed visible and foreign rows. Prove an authorized read works, then attempt direct reads, inserts, updates including scope changes, and deletes across boundaries and with absent or invalid context. Expect no unauthorized disclosure or mutation. Use trusted transaction-local identity and scope through the same transaction manager. Alternate tenants, users and restricted jobs on one pooled connection after commit, rollback and exceptions. Verify no inherited context. Discard uncertain connections. Never substitute Migration credentials.

## Durable effects and contracts

**BTS-009 — Transactions and concurrency.** Coordinate independent real PostgreSQL transactions at explicit barriers to reveal races. Race Issue creation within one Workspace and across Workspaces. Verify atomic tenant-local allocation, unique numbers, permitted gaps and no reuse after deletion. Prefix changes alter display only. Inject failures mid-move and mid-transfer and verify rollback from a fresh transaction. Race acceptance against expiry and preserve exactly one active Owner.

Verify parent archive includes children while Project archive leaves Issues accessible. Reject archived edits. Test authorized soft deletion, ordinary view exclusion and restoration within 30 days for Workspaces, Projects and Issues. Require Workspace deletion confirmation and reauthentication. Restore only eligible memberships and data, excluding departed members and independently deleted records. Block unresolved ownership. Keep deferred child restoration details open.

**BTS-010 — Adapters.** Use fakes for routine external calls to avoid delivery and outages. Test adapter mapping, timeouts and error handling separately. Restrict real provider verification to separately controlled non-production environments with safe recipients and credentials.

**BTS-011 — Jobs.** Invoke jobs explicitly with controlled time. Run twice, interrupt and resume, and race workers to expose duplicate effects. Verify idempotency, bounded authority and recovery without repeating completed work or extending proof lifetimes.

**BTS-012 — Contracts.** Compare request validation and serialized successes and failures with [API architecture](../architecture/api-architecture.md) and OpenAPI to detect client drift. Check Problem Details status matches HTTP and excludes secrets. Regenerate API types in isolation and compare with consumed types for freshness.

**BTS-013 — Organization.** Keep units beside code for discoverability. Separate integration and HTTP suites by responsibility so dependencies are explicit. Illustrative paths are `src/issues/progress.spec.ts`, `test/integration/rls/` and `test/api/sessions/`. Confirm discovery before adoption.

**BTS-014 — Time.** Inject a clock and specify instants and user time zones to avoid wall-clock races. Advance just before, at and after expiry and local midnight, including daylight-saving changes. Verify Today follows personal time and expired authority fails. Avoid real sleeps and leave undecided boundaries explicit.
