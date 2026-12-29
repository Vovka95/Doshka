# Doshka

Doshka is a work-management application for individuals, freelancers and small teams. The [product vision](docs/product/vision.md) brings projects and issues across multiple workspaces into a private Personal Space while keeping workspace data separate.

**Current implementation.** The [client features](webClient/src/features/) focus on authentication, including sign-up, login, email confirmation and password recovery. The [API features](webApi/src/features/) cover authentication and users. This source inventory does not establish runtime readiness or security compliance.

**Approved MVP.** The [scope](docs/product/scope.md) includes workspace collaboration, projects, issues and sub-issues, workflows, labels, grouped views and Personal Space. Use the scope and [deferred decisions](docs/product/deferred-decisions.md) when planning work. These capabilities are targets.

## Repository map

| Path | Contents |
| --- | --- |
| [Root manifest](package.json) and [lockfile](package-lock.json) | npm workspaces and shared scripts |
| [webClient](webClient/) | React 19, TypeScript, Vite, React Router, TanStack Query, Zustand, Axios, Tailwind CSS, React Hook Form and Zod |
| [webApi](webApi/) | NestJS, TypeScript, TypeORM, JWT authentication, Swagger, Jest and [migrations](webApi/src/migrations/) |
| [infrastructure](infrastructure/) | [Docker Compose](infrastructure/docker-compose.yml), [Dockerfiles](infrastructure/docker/), PostgreSQL 16 and pgAdmin |
| [.github/workflows](.github/workflows/) | GitHub Actions PR checks |
| [docs](docs/) | Product, design, engineering, testing and development decisions |

## Local development

Managed Local starts [Mailpit](http://localhost:8025) with `npm run docker:dev`. Its inbox survives `npm run docker:stop`. Manual Local installations use a private temporary mailbox. See [how to inspect captured email](docs/development/environment-configuration.md#inspect-local-authentication-email). API startup also requires an approved Local database and Runtime role. The frontend and focused configuration tests can run independently.

### Prerequisites

Use Git, npm and a compatible Node.js version for host development. The root declares Node 20 or later. Locked Vite requires `^20.19.0 || >=22.12.0`. For containers use Docker with Compose and available local ports. Start from the [Doshka repository](https://github.com/Vovka95/Doshka).

~~~sh
git clone https://github.com/Vovka95/Doshka.git
cd Doshka
~~~

### Prepare local configuration

Read the [environment contract](docs/development/environment-configuration.md) for exact bindings, precedence and troubleshooting. Replace placeholders with approved Local settings only. Keep credentials private and untracked.

For a fresh managed installation, use [managed setup](docs/development/environment-configuration.md#managed-local-setup-contract) before creating any manual configuration files. The following examples cover manual configuration.

| Consumer | Local configuration |
| --- | --- |
| Compose | [Infrastructure example](infrastructure/.env.example) for `infrastructure/.env`. Supplies ports, PostgreSQL initialization and pgAdmin settings. |
| API | [Runtime example](webApi/.env.backend.example) for `webApi/.env.backend`. Only the Compose database at `database:5432` is approved. |
| Browser | [Frontend example](webClient/.env.frontend.example) for optional `webClient/.env.frontend`. Use public values only. |
| Migration | [Separate process reference](webApi/.env.migration.example). Keep real Migration credentials outside the repository and mounted workspaces. |

### Run the frontend independently

With dependencies installed, run the following from the repository root in a POSIX shell. The launcher must select Local explicitly, even when a frontend file exists.

~~~sh
VITE_APP_ENV=local VITE_API_URL=http://localhost:4000 npm run web:dev
~~~

Open `http://localhost:5173`. Vite requires that port and uses `--host`, so check network exposure. The HTTP client appends `/api`. Requests requiring the backend will fail while the API is unavailable.

### Start the Local stack

Run `npm run docker:dev` after verifying that the approved Local database already has a compatible schema and the restricted Runtime role has the required grants. For a fresh managed installation, run `npm run docker:setup` first. For a fresh manually configured database, run `npm run docker:db:start` to start only the database service, provision it, apply the reviewed migrations through the dedicated one-shot service, and grant Runtime access before starting the stack. Migration execution and provisioning each require separate authorization. Follow the [Local setup and transition procedure](docs/development/database-role-provisioning.md) and the [migration command contract](docs/development/environment-configuration.md#apply-a-reviewed-migration).

**Missing Managed Local PostgreSQL volume?** If you intentionally deleted it and want an empty database, run `npm run docker:setup` without flags. Leave the installation files in place. If you need the old data or are unsure which Docker daemon is active, cancel and [review the recovery options](docs/development/environment-configuration.md#recover-a-missing-managed-local-postgresql-volume).

## Commands and side effects

Run from the repository root. Check [root](package.json), [Frontend](webClient/package.json) and [Backend](webApi/package.json) scripts before use. See [Local Docker commands by installation mode](docs/development/environment-configuration.md#local-docker-commands). Database helpers, application shells, the pgAdmin launcher and volume removal are available only on manual installations.

| Command | Effect |
| --- | --- |
| `npm run docker:ps` / `npm run docker:logs` | List Local services / follow their logs |
| `npm run docker:doctor` | Check Local prerequisites, configuration, and Docker metadata. [Diagnostic checks](docs/development/environment-configuration.md#diagnose-the-local-stack) |
| `npm run docker:setup` | Prepare or verify Managed Local, or [recover a missing PostgreSQL volume](docs/development/environment-configuration.md#recover-a-missing-managed-local-postgresql-volume) with explicit approval. Then run `npm run docker:dev`. |
| `npm run docker:setup -- --config-only` | Prepare managed Local configuration for a new installation. [Managed setup contract](docs/development/environment-configuration.md#managed-local-setup-contract) |
| `npm run docker:setup -- --provision-only` | Prepare managed PostgreSQL prerequisites and pgAdmin without applying the initial migration. |
| `npm run docker:reset` | Managed Local only. Stop the application first, then confirm deletion of all users and database-backed tokens and sessions. Existing access JWTs may remain valid until expiration. [Reset procedure](docs/development/environment-configuration.md#reset-managed-local-application-data) |
| `npm run docker:stop` | Remove Local containers and the project network while retaining named volumes |
| `npm run docker:db` | Manual only. Open `psql` in the Local `database` service with its configured initialization login |
| `npm run web:ci` / `npm run api:ci` | Install workspace dependencies including dev dependencies. Install scripts may run |
| `npm run web:lint` | Lint without automatic fixes |
| `npm run api:lint` | **Writes source** through ESLint auto-fix |
| `npm run web:build` / `npm run api:build` | Compile and write build artifacts. The frontend requires validated public settings. |
| `npm run test:config -w webClient` | Compile and run focused frontend configuration tests |
| `npm run test -w webApi` / `npm run test:e2e -w webApi` | Run Jest / HTTP suite. Inspect startup and verify isolated disposable Test dependencies first |

**Destructive maintenance for manual installations only.** `npm run docker:maintenance:remove-volumes` requires separate authorization and interactive confirmation. It permanently removes Local PostgreSQL and pgAdmin volumes. Follow the [Local targeting, backup and recovery procedure](docs/development/environment-configuration.md#local-docker-commands).

## Verification and contribution

The [PR workflow](.github/workflows/pr-checks.yml) installs, lints and builds both workspaces for PRs into dev and main. Both jobs run focused configuration tests. See the [isolated verification commands](docs/development/environment-configuration.md#focused-verification). The HTTP suite still requires a disposable Test harness. Compare actual results with the [testing strategy](docs/testing/README.md) and [required gates](docs/testing/test-infrastructure-and-ci.md).

Start with [CONTRIBUTING.md](CONTRIBUTING.md). The owner manually supplies task descriptions, approves plans and handles Git operations. Integrate through feature/fix → dev → main with separate release approval.

- [Product](docs/product/README.md) · [Architecture](docs/architecture/README.md) · [Decision records](docs/adr/README.md)
- [Engineering](docs/engineering/README.md) · [Development workflow](docs/development/README.md) · [AI guidance](docs/ai/README.md) · [Agent instructions](AGENTS.md)
