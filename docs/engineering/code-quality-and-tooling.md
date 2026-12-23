# Code Quality and Tooling

[Engineering guide](README.md) · Approved target standards

## Verification layers

During development run relevant workspace checks and inspect the diff. At commit time keep feedback fast. In the Pull Request describe scope, affected contracts, verification results and outstanding risks. Reviewers check behavior, authorization and exceptions alongside automated CI results.

Integration and deployment are separate decisions. Follow [infrastructure controls](../architecture/infrastructure-architecture.md) and [ADR-014](../adr/ADR-014-releases.md) for environment isolation, release approval and migration safety. A green PR does not authorize deployment or database changes.

## CQT-001 — Linting Strategy

Use ESLint with shared TypeScript rules and specialized Frontend and Backend rules.

Share rules for unsafe TypeScript patterns. Scope React Hooks and browser globals to client files and Node rules to Backend files so each environment catches relevant mistakes.

## CQT-002 — Code Formatting

Use Prettier with a common repository configuration and justified exceptions.

Keep editor and CI output consistent with the root configuration. Document narrow exclusions such as generated output when formatting would create regeneration churn.

## CQT-003 — Type Checking

Provide separate Frontend and Backend typecheck commands, strict TypeScript, and mandatory CI type checking.

Run both workspace checks independently of bundling so a successful build cannot mask a skipped project. Include each relevant TypeScript project in verification.

## CQT-004 — Architecture Enforcement

Automatically check import restrictions, circular dependencies, and architecture boundaries. Select compatible tooling after repository evaluation.

Check FSD import direction and public APIs, Backend module ownership and cycles. Evaluate alias resolution and workspace support on known valid and invalid imports before selecting a tool to avoid false confidence.

## CQT-005 — Lint and Type Exceptions

Permit only local, justified exceptions with clear rationale. Do not weaken global rules to make checks pass.

Limit a suppression to the affected diagnostic and line. Explain the verified invariant and removal condition. Broad disables hide future violations. Track debt under GCS-012.

## CQT-006 — Developer Commands

Provide standard root commands for linting, formatting checks, type checking, tests, and builds, with application-specific execution available.

Expose the same checks from the root and per application so developers can reproduce CI failures. Keep check-only execution distinct from rewriting files to reveal drift.

## CQT-007 — Git Hooks

Use fast staged-file checks and commit message validation locally. Run comprehensive checks in CI.

Limit local checks to quick feedback on staged changes and message structure. Repeat required checks in CI because local hooks may be absent.

## CQT-008 — Commit Conventions

Use Conventional Commits with meaningful messages, appropriate scopes, and atomic changes.

Use `type(scope): summary` with an optional meaningful scope. For example, `fix(issues): preserve filters after refresh` describes a reviewable change. Separate unrelated fixes to simplify reversal.

## CQT-009 — Branching Strategy

The owner confirms two long-lived branches. Start short-lived feature or fix branches from `dev`, develop there and open a Pull Request into `dev`. After automated checks and applicable review, merge into `dev`, the development and integration branch. Keep changes focused to limit drift. Several related merges may complete one logical block.

Release that block through a Pull Request from `dev` to `main`, the Production release branch. Run release checks, obtain explicit approval and merge the approved revision. Production deployment follows integration into `main`. Where deployment follows merge automatically, explicit owner approval of the reviewed release and its merge together may authorize release. Merge alone is insufficient. Preserve the [controlled migration and deployment process](../adr/ADR-014-releases.md), infrastructure and security controls, and safe, non-destructive smoke checks.

Protect the primary release branch and verify protections on the intended target. The workflow is confirmed independently of hosted protection, required checks, review enforcement and deployment triggers, which remain unverified.

## CQT-010 — CI Quality Gates

Require successful linting, formatting checks, type checking, architecture checks, applicable tests, builds, and appropriate security finding evaluation before integration.

Apply development gates to Pull Requests targeting `dev`. For `dev` to `main`, apply release gates including relevant [extended verification](../testing/test-infrastructure-and-ci.md). These are requirements pending full implementation or verification.

Require evidence for each applicable gate on the proposed revision. Evaluate security findings before merge and record applicability decisions so missing jobs cannot be mistaken for successful checks.

## CQT-011 — Dependency Management

Use lockfiles, reproducible installations, automated dependency monitoring, and controlled dependency updates through Pull Requests.

Commit manifest and lockfile changes together. Use clean lockfile installs in CI and review automated update PRs for compatibility and transitive changes to prevent unexplained dependency drift.

## CQT-012 — Security Scanning

Use dependency scanning, secret scanning, and static security analysis according to repository capabilities. Prioritize findings according to risk.

Assess exposure, exploitability and impact. Prioritize reachable severe defects and possible credential exposure. Record triage without copying secret values into PRs. Report unavailable checks explicitly.

## CQT-013 — Legacy Code and Technical Debt

Establish a baseline of existing violations, prevent new violations, and incrementally remediate existing problems through separate backlog tasks.

Inventory findings by workspace, rule and location at a known revision. Compare incoming changes with that baseline, block new violations and shrink the inventory as separate fixes land. Avoid blanket exclusions that allow regression.

## CQT-014 — Quality Gate Failures

Investigate failed checks, resolve relevant failures, and rerun verification. Document unrelated failures. Never conceal failed checks or bypass required quality gates.

Inspect logs and reproduce the failing step. Compare against the base revision to establish unrelated failures, link evidence and track resolution. Rerun affected checks after fixes and keep integration blocked while required checks fail.

## Repository observations

These observations come from tracked files. Script availability does not establish successful execution.

| Evidence | Current behavior and gaps |
| --- | --- |
| [Root scripts](../../package.json), [client](../../webClient/package.json), [API](../../webApi/package.json) | Root scripts include `npm run web:lint`, `npm run api:lint`, `npm run web:build` and `npm run api:build`. API lint uses `--fix` and API format writes files. No complete root check suite or standalone workspace typecheck scripts. See [test commands and coverage](../testing/test-infrastructure-and-ci.md#repository-evidence) for the client configuration tests and API test suites. |
| [Client compiler](../../webClient/tsconfig.app.json), [API compiler](../../webApi/tsconfig.json) | Client uses strict checking and builds with `tsc -b` before Vite. API enables strict null checks but disables implicit-any diagnostics and strict bind/call/apply checks. |
| [Root ESLint](../../eslint.config.js), [API ESLint](../../webApi/eslint.config.mjs), [Prettier](../../.prettierrc) | Root rules include React and browser settings. API has separate type-aware rules and disables explicit-any enforcement. Prettier specifies single quotes, trailing commas and a tab width of four. |
| [PR workflow](../../.github/workflows/pr-checks.yml) | PRs to `dev` and `main` run workspace clean installs, lint, builds, frontend configuration tests and focused Backend configuration and email tests. See [Test infrastructure and CI](../testing/test-infrastructure-and-ci.md#repository-evidence) for coverage gaps. API auto-fixes can mask changes in CI. |
| [Lockfile](../../package-lock.json) and repository settings | npm lockfile is tracked. Hosted branch protection, required checks, security services and locally installed hooks remain unverified. Workflow triggers alone cannot identify the protected primary branch. |

## Open implementation choices

ESLint, Prettier and strict TypeScript checks are approved. Exact additional script names, shared configuration layout, violation counts and rollout order remain open. Evaluate candidates against workspace compatibility, maintenance cost and hosted capabilities.

- Steiger and Dependency Cruiser could check slice conventions and dependency graphs.
- Husky, lint-staged and Commitlint could support local checks.
- Dependabot and CodeQL could support dependency monitoring and static analysis. Verify secret scanning coverage separately.

These candidates are optional. Detailed test strategy, framework selection, coverage policy and test environments belong to the testing phase.
