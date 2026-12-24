# Test infrastructure and CI

[Testing guide](README.md) · [Infrastructure architecture](../architecture/infrastructure-architecture.md) · [Quality gates](../engineering/code-quality-and-tooling.md)

## Repository evidence

Static inspection establishes declared commands and files only. No runtime results or hosted enforcement are implied.

| Evidence | Observed scope and gaps |
|---|---|
| [Root scripts](../../package.json) and [Frontend scripts](../../webClient/package.json) | Workspace lint and build commands exist. Frontend `test:config` uses TypeScript and the Node test runner. No unified test command or tracked browser suite was found. |
| [Backend manifest](../../webApi/package.json) and [HTTP Jest configuration](../../webApi/test/jest-e2e.json) | Jest with ts-jest, NestJS Testing and Supertest declared. The [controller spec](../../webApi/src/app.controller.spec.ts) and [HTTP spec](../../webApi/test/app.e2e-spec.ts) expect Hello World! The HTTP spec imports bare AppModule without validated registration or disposable infrastructure. Keep it out of routine verification. Focused Jest tests cover configuration and consumer wiring with synthetic inputs and mocked infrastructure. |
| [Local Compose](../../infrastructure/docker-compose.yml) and [disposable PostgreSQL role fixture](../../webApi/test/database/README.md) | Local PostgreSQL uses persistent `db_data`. Local reset commands are unsafe for test cleanup. The separate PostgreSQL fixture uses temporary storage and a loopback port. It supports offline preflight and spec-selection checks and separately authorized live role, migration transition, Runtime auth and cleanup, and transport checks. Runtime checks invoke services without opening an HTTP listener. See [recorded fixture evidence and outstanding checks](../development/database-role-provisioning.md#restrictions-and-evidence). |
| [PR workflow](../../.github/workflows/pr-checks.yml) | PRs into dev and main run workspace installs, lint and builds. Both jobs run [focused configuration tests](../development/environment-configuration.md#focused-verification). Only the frontend build receives the synthetic public Test bindings. Root api:test is absent. API lint uses auto-fix. Dedicated formatting, type, architecture, security, extended and release verification are not demonstrated. |

## Manual Local integration workflow

The [Local Environment Integration workflow](../../.github/workflows/local-environment-integration.yml) uses one disposable GitHub-hosted Ubuntu 24.04 runner per dispatch. Follow the [disposable Local CI authorization policy](../ai/operational-boundaries.md#disposable-local-ci-authorization). Merge the trusted tooling through normal review to `dev`, configure its required Environment protection, then dispatch from `dev` against the reviewed feature-tip SHA. For schema modes, supply the reviewed SHA-256 of `webApi/src/migrations/1772654285985-InitSchema.ts`. Workflow reruns fail closed. A fresh dispatch and Environment review are required.

- **Provisioning only** requires provisioning approval. It checks restricted logins, extension, service-specific credential files, and the password-free pgAdmin registration. A repeated setup verifies credentials, catalog, registration, and volumes without preparing a schema. No application tables or migration history should exist.
- **Cumulative** requires all three approvals. It runs setup and then development startup without a separate build command, checks missing-image builds, signup and the backing PostgreSQL row, Runtime restrictions, and shutdown/restart retention. The warm restart performs a second signup and verifies both records through Runtime. It reports cold and warm command and readiness times.
- **Manual compatibility** also requires all three approvals for its fresh synthetic fixture. It uses the existing manual environment format and a separately scoped initial migration before testing manual startup and shutdown. The legacy Compose configuration exposes its synthetic Admin and pgAdmin bindings to the trusted daemon. Managed secret-delivery assertions apply to the managed modes.

The protected job verifies the current run’s owner approval and Environment protections before candidate checkout. CI catalog and manual fixture SQL is reviewed in the trusted checkout's `infrastructure/test/ci/sql/` directory. Review changes to those fixtures independently from application SQL. The host hashes the compiled migration archive from a stopped container based on the immutable Migration image ID. Hosted enforcement and the extraction path still require live verification.

Managed credential checks cover dedicated mounts, sampled running-service logs and arguments, rendered Compose, build inputs, and image metadata. The Migration probe inspects mount delivery using a substitute process. Transient exposure during real Migration execution and saved-image layer contents remain unverified.

The workflow publishes sanitized results only. It does not publish child diagnostic output, credential values, artifacts, or caches. Cleanup uses volume-preserving shutdown on confirmed resources. Runner disposal retires the fixture. Hosted enforcement, real container findings, performance baselines, and existing macOS and WSL 2 gaps remain open until separately authorized verification.

Run the offline gate, relay, and scenario tests with `python3 -B -m unittest discover -s infrastructure/test/ci`. The tests use synthetic observations and a local Node readline fixture. They do not contact GitHub, Docker, or PostgreSQL.

## Approved environment requirements

**TIC-001 — Isolation.** Local development retains its own data. Test requires separate disposable services, credentials, targets and configuration. Production stays outside test execution. Before migration, seeding or cleanup, fail closed on missing, ambiguous or persistent targets to prevent data loss. For example, require explicit Test mode and match the resolved endpoint, database and role to a disposable instance provisioned for this run. A name suffix alone is insufficient. Never fall back to Local credentials.

**TIC-002 — Provisioning.** Use disposable Docker services. Evaluate dedicated Compose for shared stack startup and Testcontainers for suite-managed lifetimes against existing configuration, CI support, cleanup and parallel costs. Defer the choice until evaluated.

**TIC-003 — Initialization.** Provision separate roles and apply reviewed explicit TypeORM migrations with Migration authority. Verify constraints, grants and RLS before running application checks as Runtime. Schema synchronization would hide migration defects.

**TIC-004 — Data.** Use reusable factories with deterministic defaults and minimal synthetic fixtures to keep failures explainable. Build complex scenarios explicitly, for example two Workspaces, a shared user and a private Issue in each. Keep sensitive real data out.

**TIC-005 — Cleanup.** Roll back only when all effects share the test transaction. For independent HTTP connections or committed jobs, clean owned data or dispose of the verified target even after failure. Isolate parallel workers by database, schema or instance as needed to prevent interference. Keep racing transactions within a scenario on the same target.

## Execution and release requirements

**TIC-006 — Commands.** Provide root and application commands, focused suites, watch mode and one documented full verification entry point so local evidence is reproducible. Existing Backend examples from the repository root, subject to verified safe configuration, are listed below. The HTTP suite needs isolation before use.

```sh
npm run test -w webApi
npm run test -w webApi -- --runTestsByPath src/app.controller.spec.ts
npm run test:watch -w webApi
npm run test:cov -w webApi
npm run test:e2e -w webApi
```

Illustrative future workflow only. During development run a focused suite, such as `npm run test -w webClient -- IssueView`, then its integration suite. Before review run a proposed `npm run verify` that provisions isolated dependencies, runs development gates, collects results and disposes of resources on success or failure. These proposed scripts are absent.

**TIC-007 — Development PRs.** The owner confirms short-lived feature and fix branches start from dev and return by PR after checks and applicable review. Multiple merges into dev may complete a logical block. Require CQT-010 lint, formatting, type checking, architecture checks, applicable Backend and Frontend tests, database and API integration, critical Chromium E2E, application builds and security finding evaluation. Select cases by risk and baseline. Record applicability and investigate failures so a skipped job cannot appear successful.

**TIC-008 — Extended runs.** Run broader suites on a schedule, before relevant releases and for high-risk changes to catch failures outside fast checks. For example, session changes warrant multi-browser refresh races and revocation checks. Schema changes warrant migration and recovery rehearsals. Exact cadence remains open.

**TIC-009 — Performance.** Reproduce representative data volumes, concurrency, device conditions and workloads in controlled environments. Record endpoints, measurement boundaries and cold-start treatment for comparable baselines. Preserve [NFR-PERF-001–002](../product/non-functional-requirements.md) including p75 Web Vitals and p95 API targets. Refine tooling and verification thresholds after measurement.

**TIC-010 — Migrations.** Rehearse both empty installation and upgrade from a representative previous schema with synthetic records. Check references, counts, counters, constraints, access isolation and overlapping application versions. Interrupt a backfill and verify safe resumption. Rehearse recovery in isolation and reconcile later writes and allocated numbers. A down migration cannot guarantee data recovery.

**TIC-011 — Evidence.** Retain appropriate test and coverage reports, failure logs, screenshots and traces for diagnosis. Restrict access and retention. Exclude credentials, cookies, verification links and unnecessary personal data before capture or publication. Disable unsafe capture. Reporting tools and retention periods remain open.

**TIC-012 — Agent handoff.** Report commands actually executed, outcomes, tests changed, acceptance criteria verified, omissions, failures and residual risk so reviewers can assess evidence. Never count unexecuted checks as passes.

> Illustrative fictional report only. Added progress unit cases. Ran `npm run test -w webApi -- progress`. Empty eligibility passed (BR-PRJ-004). Archived leaf inclusion failed (BR-PRJ-003), expected 50%, received 0%. FR-PRJ-007 remains incomplete. Database and browser suites skipped because isolated services were unavailable. Persisted progress remains unverified. Integration blocked.

**TIC-013 — Release.** The confirmed release PR goes from dev into main, the Production release branch. Deployment follows integration into main. To prevent unreviewed promotion, apply this verification sequence under [ADR-014](../adr/ADR-014-releases.md).

1. Verify applicable gates and extended suites on the candidate. Review migration compatibility, recovery readiness, smoke plan and stop conditions. Recheck changed revisions.
2. Require explicit human release approval. If deployment follows merge, explicit owner approval and merge of that reviewed PR may together authorize deployment. Merge alone cannot. Hosted protections, required checks, review enforcement and deployment triggers remain unverified.
3. Keep Production migrations separately controlled with reviewed Migration access. Preserve infrastructure and security restrictions. Authorized operators check liveness, readiness and safe read-only application behavior after deployment. Avoid destructive probes and real external effects. Stop on failure and obtain human authorization for rollback or repair.

**TIC-014 — Maintenance.** Track duration, flakes, duplicate coverage and obsolete cases to preserve useful feedback. Profile slow setup, isolate independent workers and remove redundant cases only after confirming critical risks still have coverage. Apply [flaky test rules](testing-strategy.md) to intermittent failures.
