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

These instructions reflect checked-in configuration. Local startup and service readiness still require verification on your machine.

### Prerequisites

Use Git, npm and a compatible Node.js version for host development. The root declares Node 20 or later. Locked Vite requires `^20.19.0 || >=22.12.0`. For containers use Docker with Compose and available local ports. Start from the [Doshka repository](https://github.com/Vovka95/Doshka).

~~~sh
git clone https://github.com/Vovka95/Doshka.git
cd Doshka
~~~

### Prepare local configuration

Keep local values private and untracked. Obtain approved development configuration from the owner. Never use Production credentials. Inspect the effective target without printing secrets.

| Location | What to configure |
| --- | --- |
| `infrastructure/.env` | Compose ports (`PORT`, `FRONTEND_PORT`, `DATABASE_PORT`, `PGADMIN_PORT`), Local database connection and credentials, SSL settings and local pgAdmin account. Keep `DATABASE_SYNCHRONIZE=false`. |
| `webApi/.env.backend` | Local database URL and settings, API port, allowed Frontend origins, local JWT signing and expiry settings and safe mail configuration. Use fake or approved non-production services. Avoid real deliveries. |
| `webClient/.env.frontend` | Compose client configuration. Compose sets `VITE_API_URL` from the published API port. For host development supply the API origin in the Vite process environment. The [HTTP configuration](webClient/src/shared/api/http/httpConfig.ts) appends `/api`. Never put secrets in client variables. |

For container connections the database service is `database` on port 5432. From the host use the published Local port. Check Compose overrides and the resolved database, host and role for both the API and migration process. Match the browser origin to the API allowlist and the published client port to Vite's actual listening port.

### Choose a startup path

**Containers.** From the root, `npm run docker:build` builds images and runs workspace installs and the API build. Before starting, verify a confirmed Local target, disabled synchronization, reviewed pending migrations, appropriate Migration authority, explicit migration authorization and a recovery plan for existing data. Stop if any target or permission is uncertain.

**Only after these checks**, `npm run docker:dev` starts Compose services in the background and immediately invokes `docker:migration:run` inside the API container. This can change persisted data. Check service readiness and migration results separately. If startup fails, inspect state before retrying. Follow [operational boundaries](docs/ai/operational-boundaries.md).

**Host development.** With an already prepared Local schema and safe service configuration, run `npm ci` from the root to install locked dependencies. It replaces installed dependencies and may execute lifecycle scripts. Run `npm run api:start:dev` and `npm run web:dev` in separate terminals. The API watches and compiles source. Vite uses `--host`, so check network exposure.

Open the client at the address reported by Vite. For a locally published API use `http://localhost:<PORT>/api` and Swagger at `http://localhost:<PORT>/api/docs`. [Nest bootstrap](webApi/src/main.ts) falls back to 4000. Set `PORT` explicitly for Compose.

## Commands and side effects

Run from the repository root. Check [root](package.json), [Frontend](webClient/package.json) and [Backend](webApi/package.json) scripts before use.

| Command | Effect |
| --- | --- |
| `npm run docker:ps` / `npm run docker:stop` | List services / bring down the stack without requesting named volume removal |
| `npm run web:ci` / `npm run api:ci` | Install workspace dependencies including dev dependencies. Install scripts may run |
| `npm run web:lint` | Lint without automatic fixes |
| `npm run api:lint` | **Writes source** through ESLint auto-fix |
| `npm run web:build` / `npm run api:build` | Compile and write build artifacts |
| `npm run test -w webApi` / `npm run test:e2e -w webApi` | Run Jest / HTTP suite. Inspect startup and verify isolated disposable Test dependencies first |

**Data loss warning.** `docker:stop:volumes` removes volumes. `docker:reset` removes volumes, rebuilds and invokes migration-running startup. Both require separate destructive-operation authorization and safeguards. Keep them out of setup and routine troubleshooting.

## Verification and contribution

The [PR workflow](.github/workflows/pr-checks.yml) installs, lints and builds both workspaces for PRs into dev and main. Both test steps are commented out. There is no Frontend test script, root `api:test` alias or unified verification script. Compare actual results with the [testing strategy](docs/testing/README.md) and [required gates](docs/testing/test-infrastructure-and-ci.md).

Start with [CONTRIBUTING.md](CONTRIBUTING.md). The owner manually supplies task descriptions, approves plans and handles Git operations. Integrate through feature/fix → dev → main with separate release approval.

- [Product](docs/product/README.md) · [Architecture](docs/architecture/README.md) · [Decision records](docs/adr/README.md)
- [Engineering](docs/engineering/README.md) · [Development workflow](docs/development/README.md) · [AI guidance](docs/ai/README.md) · [Agent instructions](AGENTS.md)
