# Doshka security architecture

[Architecture index](README.md) · [Product baseline](../product/README.md) · [MVP scope](../product/scope.md)

**Approved target.** The numbered decisions below refine earlier deferrals. Workflows describe required outcomes. Suggested mechanisms and open questions need design review. The final evidence section describes the inspected checkout only. No deployment assurance or remediation is implied.

## Trust boundaries and decision map

The browser controls all submitted IDs, headers, filters and navigation. The API authenticates the caller and owns authorization. PostgreSQL limits rows even when a query misses a filter. Email carries narrowly scoped proof across an external boundary. Delivery alone establishes neither identity nor privileges. Background work has its own authority.

```mermaid
flowchart LR
  SPA["Browser SPA"] -->|HTTPS| API["NestJS guards"]
  API -->|Identity and session| P["Application and domain policies"]
  P -->|Authorized scope| TX["TypeORM transaction"]
  TX -->|Runtime role| DB["PostgreSQL RLS and constraints"]
  P -->|Delivery request| Mail["Email provider"]
  Mail -->|Verification link| SPA
  Jobs["Restricted jobs"] -->|Task context| TX
  Migration["Deployment migration"] -->|Separate role| DB
```

| Decision | Required control |
|---|---|
| SECARCH-001 | Short-lived JWT Access Tokens, rotating Refresh Tokens and server-side Sessions. |
| SECARCH-002 | Access in frontend memory only, refresh in protected HttpOnly cookies. Never persist authentication tokens in localStorage. |
| SECARCH-003 | Check live Session on every protected request. Revocation blocks subsequent access and refresh. |
| SECARCH-004 | Generate high-entropy opaque refresh secrets and store only hashes. Control replacement atomically. |
| SECARCH-005 | Use Argon2id for new hashes and migrate bcrypt safely without interrupting account access. Only explicitly retired test identities qualify for the [controlled pre-MVP authentication transition](#controlled-pre-mvp-authentication-transition). |
| SECARCH-006 | Combine RBAC, Workspace scope, resource checks and domain policies. |
| SECARCH-007 | Deny by default. Explicitly declare each public operation. |
| SECARCH-008 | Resolve current Membership and Permissions server-side, independent of JWT role claims. |
| SECARCH-009 | Require PostgreSQL RLS from the first Workspace persistence alongside scoped queries, authorization and integrity constraints. |
| SECARCH-010 | Require reauthentication for critical actions under Business Rules. |
| SECARCH-011 | Hash cryptographically random, purpose-bound, expiring single-use secrets and consume atomically. |
| SECARCH-012 | Control abuse by account, IP, operation and risk. |
| SECARCH-013 | Protect cookies, prevent CSRF and XSS, allowlist CORS and set security headers. Verify topology before implementation. |
| SECARCH-014 | Record structured security events excluding credentials and unnecessary personal data. |
| SECARCH-015 | Maintain a threat model, security tests, dependency scans and periodic audits. |

## Identity and session contract

Initial Doshka limits use server time. At the deadline the credential or authority expires. These settings are product choices.

| Decision | Required behavior |
|---|---|
| ISL-001 | Keep registration pending until email proof. Only then permit password establishment and activation. |
| ISL-002 | Resume abandoned or expired registrations with controlled verification resends. Protect account existence and never replace credentials through public signup. |
| ISL-003 | Single factor requires at least 15 characters. Accept at least 64, allow paste, password managers and passphrases, block common or compromised choices. No composition rules or unconditional periodic changes. |
| ISL-004 | Access JWT lifetime 15 minutes, subject to earlier Session invalidation. |
| ISL-005 | End Session after 1 hour inactive or 24 hours from creation, whichever comes first. Rotation never resets the absolute clock. |
| ISL-006 | Serialize refresh rotation and coordinate tabs. Distinguish races and lost responses from confirmed replay. Revoke the affected Session on confirmed replay. |
| ISL-007 | Registration proof lasts 24 hours, Password Reset 30 minutes and Email Change 30 minutes. Pending record retention and mail retry schedules are separate. |
| ISL-008 | Verify password and bind reauthentication to the operation for at most 5 minutes. |
| ISL-009 | Password Change revokes other Sessions and replaces current credentials within the same logical Session. |
| ISL-010 | Reauthenticate, verify the new address before switching, notify the previous address, revoke other Sessions, rotate current credentials and invalidate obsolete proofs. |
| ISL-011 | Block deletion while owning active Workspaces. Soft delete for 30 days of recovery, revoke Sessions and deny ordinary authentication. |
| ISL-012 | Restore through dedicated protected identity recovery followed by Login. |
| ISL-013 | Terminate Memberships, clear Issue assignments and Project Lead links, preserve authorship. Restoration requires new invitations to rejoin. |
| ISL-014 | Release email only after recovery expires **and** applicable permanent deletion or anonymization completes. New User inherits no identity, history, authority or recovery proof. |

```mermaid
stateDiagram-v2
  [*] --> Pending
  Pending --> Pending: Controlled resend
  Pending --> Verified: Valid registration proof
  Verified --> Active: Establish password
  Active --> Deleted: Ownership resolved and sessions revoked
  Deleted --> Active: Protected recovery then require login
  Deleted --> Retired: Window closed and disposal complete
```

Verified is a logical step. It grants no product access. A combined completion transaction may validate proof before accepting the password. A split flow must exchange proof for bounded, purpose-limited continuation authority with reviewed expiry and consumption. A link preview must never activate an account.

### Common enforcement and concurrency

Explicit public entry points are signup, registration verification and completion, resend, Login, reset request and completion. Public means no prior Session required. Proof gates still apply. Refresh requires its own cookie and live Session. Recovery initiation needs a separately reviewed public contract and completion requires recovery proof. All other operations require authenticated authority unless separately approved.

Validate JWT signature with trusted keys and allowed algorithms, expected issuer, audience, type and time bounds. Bind subject to active User, Session identifier and current credential generation or equivalent revocable state. Reject stale generations even with valid signatures. Ordinary refresh spends the old refresh secret. Sensitive rotation must also invalidate earlier access JWTs and reauthentication evidence. Fail closed if authoritative state is unavailable.

Count successful, authorized user-driven work such as opening a view deliberately or saving an edit. Record last qualifying activity monotonically on the server after checking both limits. Exclude bootstrap, polling, prefetch, keepalive, silent refresh, failures and client timestamps. Classify mixed interactive/background calls before release. Never revive an expired Session through a late touch.

For every row below, check authority again at the mutation boundary. Serialize conflicting actions by identity, Session or request with locks or conditional writes. Match proof hash, purpose, subject, intended destination, current request, unused state and expiry together. Spend proof and commit its effects once in one transaction. Roll back partial changes, reauthorize on retry and never replay a committed effect. Issue credentials only after commit. Keep mail outside locks, track delivery failures and retry safely without extending proof life. Log each named event with outcome, including denied, expired, duplicate and throttled attempts.

### Workflow decisions

| Operation and source | Authority and atomic transition | Failure, retry and event |
|---|---|---|
| Initial signup · FR-IAM-001, ISL-001 | Public email submission reserves a pending identity under normalized uniqueness. Issue registration proof without storing a password or creating a Session. | Resolve competing inserts against current state. Return a neutral acknowledgment. Record registration requested. |
| Resume or resend · ISL-002 | For pending, abandoned or expired flows, recheck eligibility and serialize controlled issuance against activation. Supersede obsolete proof. Active and reserved deleted identities remain unchanged. | Same outward response even when suppressed. Throttle delivery, allow later retry. Record resend decision. |
| Email verification · FR-IAM-002 | Require current registration proof. Verify address, establish compliant hash under that authority and activate once. Login gates subsequent access. | Expired, wrong or spent proof grants nothing. Offer controlled restart. Record verification and activation outcomes. |
| Login · FR-IAM-003 | Require verified active User and password. Recheck credential version against concurrent reset or deletion before creating an independent Session and token pair. | Generic failure, bounded retry, no partial Session on rollback. Record Login and Session creation. |
| Refresh · ISL-004–006 | Resolve opaque cookie by digest. Check account, binding, deadlines and revocation. Conditionally replace current digest once and return fresh pair. | Reject stale inputs without another grant. Record rotation or denial. |
| Concurrent refresh · ISL-006 | Coordinate a single in-flight request across tabs, signal completion without persistent secrets and serialize further requests using current cookie. One winner per digest. | Loser must never overwrite or clear winning cookie. Record collision. If response lost, stop automatic reuse and require Login absent reviewed recovery. Record confirmed replay and revoke affected Session only. |
| List and terminate · FR-IAM-007 | Read own Sessions with minimal device/time metadata. Check target ownership in conditional revocation. Disable both credentials. | Conceal foreign IDs, safely repeat own termination, clear local state if current. Record list or termination. |
| Logout · FR-IAM-008 | Resolve current authenticated Session, revoke it only, expire matching cookie and clear private state. | Repeated logout leaves it closed. On network failure clear local access and retry revocation without claiming server success. Record logout. |
| Logout All · FR-IAM-009 | Serialize against issuance, revoke all own Sessions including current, clear client state across tabs. | Repeat safely. Reject late refresh results from closed Sessions. Record global logout. |
| Reauthenticate · ISL-008 | Active Session plus password. Bind evidence to User, Session, generation, action and target. Check at authorization of that action. | Wrong scope, changed credentials or timeout require fresh proof. Prevent duplicate execution. Record challenge outcome. |
| Password Change · FR-IAM-005 | Authenticated self only. Check current authority, apply password policy, update hash and revoke others with current generation change. Preserve Session clocks. | Stale request fails. Lost replacement requires fresh Login if unusable. Record password change. |
| Password Reset · FR-IAM-004, BR-AUTH-008 | Neutral public request for eligible account. Send reset proof. Completion spends proof, replaces hash, invalidates sibling reset grants and revokes **all** Sessions. Require new Login. | No automatic Session. Invalid or expired proof requires fresh request. Record request and completion separately. |
| Email Change · FR-IAM-006 | Reauthenticated self authorizes a specific pending address. Verify new address under bound request and current Session. Recheck uniqueness and authority, switch, retire stale recovery and verification proofs, rotate current generation and revoke others. Notify old address after commit. | Conflict or stale request keeps old address. Restart authorization as needed. Retry notice separately. Record initiation, change and delivery outcome. |
| Delete account · BR-AUTH-010–011 | Authenticated self. Serialize against Workspace creation, restoration and transfer. Require transfer or deletion of every active owned Workspace first. Commit ISL-011–013 and invalidate ordinary proofs together. | Ownership conflict blocks all effects. Repeated requests cannot extend retention. Record denial or deletion. |
| Restore account · FR-IAM-010 | Require dedicated identity proof within 30 days. Serialize against disposal. Recheck ownership constraints, consume recovery authority and reactivate without Sessions or old Memberships. | Fail closed on ambiguous identity, elapsed window or disposal. Require Login and new invitations. Record recovery attempt and result. |

Owner transfer initiation, Workspace deletion and Email Change authorization require password reauthentication (BR-WS-008–009, BR-AUTH-009). A pending offer or address proof has its own clock and cannot serve as reusable reauthentication. Decide whether delayed email completion needs a fresh challenge, and approve additional challenge triggers including password change and account deletion before implementation. Recovery proof method, lifetime and credential restoration remain open. Ordinary reset cannot substitute for restoration.

For retained bcrypt credentials, verify using existing semantics and migrate on successful proof with a conditional hash replacement. Never overwrite a concurrent change. Review ambiguous legacy input truncation before rehashing and provide protected recovery where needed. Apply new policy on establishment and replacement. Benchmark Argon2id parameters for capacity and abuse resistance. See [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html), [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and [session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

### Controlled pre-MVP authentication transition

Under SECARCH-005, a separately approved transition procedure may explicitly retire existing pre-MVP test identities, their bcrypt credentials, Sessions and outstanding authentication proofs. The new authentication implementation need not preserve access or legacy credential compatibility for those retired identities. Safe credential migration and account continuity remain required for retained identities and future Production users.

All other security, environment isolation and operational safeguards remain in force. This exception alone authorizes no database reset, data deletion, migration creation or execution, or Production operation. Each requires separate authorization and applicable safeguards.

## Authorization and isolation decisions

| Decision | Required control |
|---|---|
| ARLS-001 | Authentication and basic guards precede application use-case and domain resource policies. |
| ARLS-002 | RLS isolates Workspace and applicable user rows. Application policies enforce the complete permission model. |
| ARLS-003 | Derive transaction-local context from verified identity and authorized scope. Use only its EntityManager and prevent pool leakage. |
| ARLS-004 | Separate least-privilege Runtime and Migration roles. Runtime cannot bypass RLS or use administrative authority. |
| ARLS-005 | Personal Space requires current active Memberships plus view-specific filters. |
| ARLS-006 | Background tasks use explicit, narrowly privileged system contexts and policies. |
| ARLS-007 | Conceal inaccessible private resources with 404. Return 403 for prohibited actions on known resources. |
| ARLS-008 | Workspace Invitations expire after 7 days. Control resends, verify matching email and enforce role hierarchy. |
| ARLS-009 | Ownership Transfer requests expire after 24 hours. Revalidate both parties at completion. |
| ARLS-010 | Require dedicated PostgreSQL integration tests for isolation, negative permissions, lifecycle and pool reuse. |

### Grant evaluation

The [30-row permission matrix and AUTHZ-001–010](../product/roles-and-permissions.md) and [Business Rules](../product/business-rules.md) govern. Workspaces supplies current access policy. Resolve the real parent Workspace of each object, match route and referenced entities, require one current role per active Membership, check grant, actor, target and lifecycle. Never authorize from a path alone, creator field, cached view or client control. Recheck sensitive writes under locks or version conditions covering Session, Memberships, resource and dependencies. If a competing removal or downgrade wins, reject or restart with current authority. Apply disclosure rules to nested lookups, errors and counts. Invalid authentication yields 401 for protected bearer requests.

| Minimum role | Additional grants and restrictions |
|---|---|
| Viewer (5 total) | View Workspace, members, Projects, Issues and workflow configuration. |
| Member (17) | Create, edit and archive Projects. Create, edit, assign, change status, move, archive, delete and restore Issues. Manage Labels. Includes others' work. |
| Admin (27) | Edit Workspace settings and prefix, manage both status sets, delete and restore Projects, invite, remove, change roles and manage invitations. May manage only Member and Viewer targets and grant only those roles, including indirect changes. |
| Owner (30) | Delete and restore Workspace, transfer ownership. Only Owner can appoint Admin. Never grant Owner through normal role changes or invitations. |

- **Self** — Bind User profile, settings, Sessions and View Preferences to the caller even for Viewer or zero Workspaces. Require current access for Workspace context and referenced shared data. Project Lead confers no authority. Only active same-Workspace members are eligible for assignment or lead links.
- **Shared data** — No private Projects or Issues in MVP. Validate project, parent, labels and workflow in the same Workspace. Allowed transitions still require status-change rights. Preserve category coverage, defaults, valid replacements and uniqueness. Warn on category change. Detach deleted Labels atomically (BR-CFG-001–010).
- **Lifecycle** — Archived entities remain readable, hidden by default where applicable and require unarchive before editing. Project archive leaves Issues accessible. Parent Issue archive includes children. Exclude soft-deleted rows from ordinary reads and search. Restore only by matrix grant within 30 days, preserving independent archive state. Validate cascades and explicit child or Project deletion choices. Leave unarchive grants and ambiguous associations open (DD-012–014).
- **Personal Space** — Start with active Workspaces joined through current active Memberships. Assigned to me matches caller assignment, Created by me matches authorship within that scope. My Issues may include completed, canceled and undated work and offers separate archived views. Today and Upcoming require assignment and exclude Completed and Canceled by category. In personal timezone, Today means start today or due today or overdue. Upcoming means either date in the future. Deduplicate per view. Overlap rules remain open (DD-018). Filter before search, grouping, counts and pagination. Zero Memberships yields empty results. A board move rechecks the original Issue and its own workflow. Cursors never preserve lost access.

## PostgreSQL enforcement

1. Authenticate first through a limited identity lookup path. Bootstrap Session or proof lookup must expose only the necessary validation operation, never an arbitrary user-selected context. Review these entry points separately.
2. Begin a transaction on one checked-out connection. Establish verified principal locally. Check current Membership and Workspace state before selecting requested tenant scope. Use a distinct constrained personal-read scope for multiple tenants. A supplied Workspace ID is a candidate only. Missing, malformed, stale, mismatched or unknown contexts must expose no protected rows and permit no mutation.
3. Pass the transaction-scoped TypeORM EntityManager through every repository, nested service, relation load and projection. No global repositories, detached lazy loads or parallel work on unrelated connections. Include explicit scope predicates. Commit or roll back before release. Discard uncertain connections. Never rely on session-wide settings. Rebuild context and recheck authority on retries.
4. Apply RLS to Workspace roots, Memberships, Invitations, transfers, Projects, Issues, hierarchies, join tables, Labels, workflows, statuses, counters and scoped preferences from first persistence. Scope personal preferences, profile and Session management by User. Restrict credential and token stores to dedicated operations. Expose only authorized member projections of other users. Review views, raw queries and new tables for equivalent enforcement.
5. Restrict SELECT and DELETE by existing row, INSERT by proposed row and UPDATE by both. Prevent tenant or owner reassignment even between two authorized Workspaces. Enforce scoped foreign keys, uniqueness and valid relationships independently. Review combined policies for accidental widening. Constraints can reveal existence through errors. Sanitize conflicts.
6. Runtime must be a non-owner without superuser, BYPASSRLS, schema alteration, role escalation or unrestricted bulk privileges such as TRUNCATE. Keep Migration credentials out of API and workers. Review owner behavior and forced RLS where applicable. RLS does not secure arbitrary SQL executed with control of trusted context. Parameterize values and allowlist query structure.

See PostgreSQL [row security and exceptions](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) and [transaction-local settings](https://www.postgresql.org/docs/current/sql-set.html). Verify against the deployed major version and pooling mode before implementation.

### Exceptional access paths

Membership policies consulting Membership through themselves or Workspace policies can recurse. Design a nonrecursive self-tenure lookup and independently validate tenant state. Review any privileged helper for fixed purpose, safe name resolution, minimal owner rights, explicit callers, validated arguments, bounded outputs and logging. No general privilege switch is approved.

| Transition | Limited authority and atomic invariant |
|---|---|
| Workspace creation | Verified active User may create a new root, own initial Membership and defaults together. Bind Owner to actor and generated root. Roll back incomplete bootstrap. |
| Invitation | Authorized issuer chooses permitted role. Restrict prospective access to matching verified recipient and valid invitation. Recheck tenant, issuer authority, target and role at acceptance. Consume once and create one tenure without prior tenant browsing. Resend under limits without reviving stale authority. |
| Transfer | Reauthenticated Owner creates offer only. Intended other active member accepts separately. Lock Workspace, offer and both tenures. Check deadline, original authorization, current Owner and recipient eligibility. Promote successor, demote previous Owner to Admin and close offer together. Prevent competing winners. |
| Leave or removal | Owner must transfer or delete first. Recheck hierarchy on removal. End tenure, clear all assignments and lead links, retain authorship. Deny subsequent access immediately. Rejoin by fresh invitation only. |
| Workspace recovery | Owner deletion requires reauthentication and explicit confirmation. Hide tenant immediately. Restrict recovery lookup to entitled Owner. Restore previous eligible Memberships and data without reviving departed or account-terminated tenures or independently deleted records. Block unresolved ownership cases (DD-008). |
| Account lifecycle | Limit cross-tenant cleanup to affected User and linked records including hidden Workspaces. Serialize against new grants. Never restore old access on account recovery. Preserve historical identity separately from reused email. |
| Jobs | Bind task identity to operation, tenant or specific eligible batch, deadline and permitted columns. Recheck eligibility at execution, including retention holds and concurrent restoration. Log scope and outcome. Retry idempotently without Migration credentials. |

## Browser, abuse protection and security events

Before implementation verify browser-visible Vercel SPA and Render API origins, scheme, site relationship, proxies, custom domains and cookie restrictions in isolated equivalents of each environment. Cross-origin alone does not imply cross-site. Test credentialed requests, preflight, redirects, expiry and clearing through the planned /api/v1 migration. Prefer host-only, narrow path, Secure and HttpOnly refresh cookies with the strongest compatible SameSite. Cross-site use requires SameSite=None with Secure and a browser support check. Align cookie lifetime with remaining authority and clear using matching scope.

Allowlist exact trusted origins, methods and headers for credentialed CORS. Reject unexpected origins and require CSRF proof on cookie-backed mutations including refresh and logout. Protect Login against forged initiation. Keep GET free of mutations. Use HTTPS, HSTS after domain review, restrictive CSP including frame controls, nosniff, strict referrer protection and no-store for sensitive responses. Encode output by context, sanitize permitted rich content, avoid unsafe DOM sinks and strip link secrets before analytics. HttpOnly cannot prevent injected scripts acting as the user. Clear private queries and in-flight results on logout or identity switch and invalidate affected views on access loss.

Combine account and trusted source IP budgets with operation-specific throttles, progressive delays and risk signals for signup, mail, Login, refresh, recovery, challenges and invitations. Bound expensive hash work and mail volume. Avoid permanent victim lockout and account-dependent response bodies, timing or cooldown disclosures. Review thresholds, proxy trust and distributed enforcement.

Record workflow events plus access denials, Membership and ownership changes, lifecycle transitions and privileged jobs. Include time, correlation ID, event, outcome, coarse reason and necessary internal actor, target and tenant references. Never log passwords, raw tokens, cookie or authorization headers, verification URLs or unnecessary personal data in application, proxy, mail diagnostics or traces. Restrict access, monitor tampering and alert on replay, denial spikes and unusual privilege changes. Decide retention under DD-022.

## MVP threat model and verification

Protect account control, mailbox proofs, Session secrets, tenant content, private preferences, historical attribution, keys and event integrity. Review these scenarios when trust boundaries change and during periodic audits. Use synthetic identities, isolated PostgreSQL and captured test mail. The following are required tests, with no execution claim.

| Threat and boundary | Control and negative acceptance check |
|---|---|
| Account takeover via signup or recovery | Race registration, resend, verification and reset against activation. No pre-proof password or existing credential replacement. Check abandoned and expired restart, wrong purpose, destination, duplicate consumption and rollback after injected failure. |
| Enumeration and credential abuse | Compare unknown, pending, active and deleted responses and timing. Exercise account/IP limits, compromised-password rejection, 14/15/64 character boundaries, and manager paste. For retained bcrypt credentials, test migration racing reset. After the controlled transition, verify rejection of retired credentials, Sessions and authentication proofs. |
| Session hijacking | Test just before and at 15 minutes, 1 hour idle and 24 hours absolute. Background refresh cannot keep idle access alive. Reject validly signed stale JWTs immediately after targeted termination, logout, global logout or deletion. Preserve unaffected Sessions. |
| Refresh replay | Race tabs, reorder responses, lose a response and race revocation. Assert one successor, no stale cookie overwrite, no automatic account-wide revocation and affected Session closure on confirmed replay. |
| Sensitive mutation | Reject expired five-minute or wrong-target challenges. Test 24-hour registration and both 30-minute proofs at boundaries. Verify old-email notice, uniqueness races and old proof invalidation. Change preserves only rotated current Session. Reset leaves none. |
| Escalation and unauthorized mutation | Test all 30 grants × four roles plus AUTHZ restrictions, self and peer actions, indirect promotions, forged lead authority, downgrade during write and removal before next read. Race 7-day invitation and 24-hour transfer acceptance with expiry, deletion and role changes. |
| Tenant leakage | Use two tenants with overlapping and disjoint users. Substitute nested references, compare concealed 404 and known 403, check counts, search, cursors, category moves, timezone edges and zero Memberships across all four personal views. |
| RLS bypass or pool contamination | Under real Runtime privileges exercise direct reads, inserts, updates of old and new scope and deletes for every protected table. Deny missing, invalid and foreign contexts. Alternate users and jobs on one pooled connection after commit, rollback and exception. Test nested propagation, recursion, no owner bypass, role switching or schema changes. |
| Lifecycle privilege revival | Test failed bootstrap rollback, archived edits, owner deletion block, cleanup and restoration races at 30 days. Preserve authorship and prior eligible Workspace members only. Deny premature email reuse, inherited grants and excessive job scope. |
| Injection, CSRF and XSS | Check parameterized searches, invalid sorts, rendered user content, security headers, forged origins and missing CSRF proof. Verify cookie delivery and removal in supported browsers. |
| Sensitive exposure and environment crossover | Inspect sanitized logs, errors, caches and build artifacts with synthetic canaries. Separate signing keys, databases, credentials, mail destinations and side effects across local, test and production. Verify database certificate trust. |
| Dependency compromise | Scan lockfiles and build dependencies in CI, triage advisories and retest upgrades. Track exceptions, owners and follow-up evidence separately. |

Use policy unit tests, API and browser integration tests and an independent database suite that cannot pass through privileged fixture connections. Record expected versus actual outcomes, versions, roles and sanitized evidence. Revisit threats after incidents and retest audit findings before closure. See [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/).

## Future OAuth and OpenID Connect

External providers and MFA remain outside MVP. Keep a stable internal User with potentially multiple login methods. Future external bindings use stable provider identifiers, including issuer and subject together for OIDC. Exchange validated provider proof for Doshka Session authority independently of Workspace rights. Never auto-link by email equality. Separately review linking, unlinking, conflicts and recovery. No AuthIdentity table is required now.

## Existing evidence and separate risk backlog

Static inspection only. No audit report or finding identifiers were located in the checkout or supplied attachment. No runtime vulnerability, deployed version or environment setting was confirmed. Reconcile external findings under their original IDs when available.

| Verified source behavior | Risk and separate follow-up |
|---|---|
| [AuthService](../../webApi/src/features/auth/auth.service.ts) accepts a signup password before proof, returns conflict for confirmed accounts and updates existing unconfirmed passwords through [UsersService](../../webApi/src/features/users/users.service.ts) by ID after an earlier state check. Confirmation updates the flag separately. | **Highest priority for deployed-version review.** Potential unauthorized password establishment or replacement across confirmation, plus enumeration. Check release provenance and verify registration integrity under concurrency in an isolated replica. Direct overwrite of an already confirmed account on ordinary sequential signup is not established. |
| [JWT strategy](../../webApi/src/features/auth/strategies/jwt-strategy.ts) returns subject only. [Token service](../../webApi/src/features/auth/services/auth-token.service.ts) issues subject-only access credentials, hashes refresh JWTs, conditionally rotates and calls user-wide revocation on digest mismatch. | Check residual access after logout or reset, idle enforcement, collision handling and unnecessary independent Session loss. Verify selected-session targeting since logoutSessionById derives its target from refresh input. |
| [One-time service](../../webApi/src/features/auth/services/one-time-token.service.ts) uses random hashed proofs and cooldowns. [Token persistence](../../webApi/src/features/auth/services/user-tokens.service.ts) conditionally marks use. Account update and revocations are separate calls. [Constants](../../webApi/src/features/auth/constants) specify 24 hours for both confirmation and reset and a six-character minimum. Hashing uses bcrypt. | Verify partial failures, competing issuance and consumption, delivery suppression, reset exposure and migration compatibility. |
| [Memory store](../../webClient/src/features/auth/model/store/accessTokenStore.ts) and [refresh coordination](../../webClient/src/features/auth/lib/authSession.ts) use module state. [Cookie utility](../../webApi/src/features/auth/utils/auth-cookies.utils.ts) uses HttpOnly, configurable Secure, production SameSite=None and /api/auth. [Bootstrap](../../webApi/src/main.ts) configures credentialed CORS. | In-tab coordination does not establish cross-tab safety. Verify effective cookie path, CSRF, origin configuration and cache eviction. |
| [Runtime](../../webApi/src/infrastructure/config/typeorm.config.ts) and the [Migration data source](../../webApi/src/infrastructure/config/typeorm-data-source.ts) use separate validated credential inputs. Both disable synchronization, automatic migrations and implicit extension installation. TLS options require certificate verification when TLS is enabled. [API module](../../webApi/src/app.module.ts) lacks the target Workspace layer. | Verify effective database roles and grants, transport trust, migration-only schema changes and environment isolation. Tenant policy enforcement and deployed privileges remain unverified. |

## Traceability and reconciliation

| Sources | Security coverage and remaining decisions |
|---|---|
| [Functional requirements](../product/functional-requirements.md) FR-IAM-001–010, FR-USR-001–004, BR-AUTH-001–012, [frontend](frontend-architecture.md) FA-009–010 | SECARCH-001–005, 010–013 and ISL-001–014 settle registration order, credential storage, lifetimes, Session effects and recovery boundaries. |
| [Domain model](../product/domain-model.md), FR-WS, FR-MEM, FR-PS, BR-WS, BR-PS, [backend](backend-architecture.md) BMB-003, [API](api-architecture.md) API-007, ARE-003 | SECARCH-006–009 and ARLS-001–010 govern grant enforcement, disclosure, transaction context and lifecycle exceptions. |
| [Principles](principles.md) AP-006–010, [system](system-architecture.md) SA-003–004, SA-009, [quality requirements](../product/non-functional-requirements.md) NFR-SEC-001–012 | Browser, abuse, logging and verification sections operationalize SECARCH-012–015 and ARLS-010. |

See the [deferred register](../product/deferred-decisions.md) for outstanding questions.

- DD-001–002 now have registration and Session rules. Pending cleanup, split verification details, replay classification, lost-response recovery, exact activity signals, tab coordination protocol and access-change notification remain open.
- DD-003–004 now have account retention, revocation, Membership, email reuse, password and proof rules. The account window is independently approved. Recovery proof, disposal mechanics, rate thresholds, challenge details and security record retention remain open.
- DD-005–006 now have invitation and transfer deadlines and revalidation rules. Duplicate, cancellation, decline, outstanding request changes and confirmation UX still need decisions. DD-008 must respect terminated Memberships. Resolve unavailable Owners before restoring affected Workspaces.
- Physical RLS policies, privileged entry points, lock strategy, key management and topology-specific browser settings still need review. No earlier deferral authorizes weakening these controls.
