# Environment configuration

[Local setup](../../README.md#local-development) · [Infrastructure policy](../architecture/infrastructure-architecture.md) · [Operational boundaries](../ai/operational-boundaries.md)

**Current availability.** Local frontend development and synthetic configuration tests can run independently. Managed Local captures mail in [Mailpit](http://localhost:8025). Manual Local uses a temporary mailbox. API startup still requires verified Local database bindings. Production remains suspended. See [trusted policies](#trusted-policies) and [database restrictions and evidence](database-role-provisioning.md#restrictions-and-evidence) for the current blockers. Configuration validation grants no authority to connect, migrate or deploy.

## Select the environment

| Required input | Local | Test | Production |
| --- | --- | --- | --- |
| API and Migration `APP_ENV` | `local` | `test` | `production` |
| API and Migration `NODE_ENV` | `development` | `test` | `production` |
| Browser `VITE_APP_ENV` | `local` | `test` | `production` |
| API `MAIL_MODE` | `capture` | `fake` or isolated `capture` | `resend` |

Use the exact lowercase values. The launching process selects the environment before any application file is read. Missing or contradictory identities fail. Vite optimization mode does not establish deployment identity.

## Local sources and precedence

1. For manual installations, the root Docker scripts use [infrastructure/.env.example](../../infrastructure/.env.example) as the template for `infrastructure/.env`. The runner reads that file with Node’s `util.parseEnv` and supplies only the listed Compose inputs. Values are literal. Unset inherited Compose controls and any shell bindings for the listed inputs before running the commands.
2. Compose explicitly maps each service's inputs. Root Docker commands combine the common Compose file with the [manual bindings](../../infrastructure/docker-compose.manual.yml) for manually configured installations. Existing bind mounts expose `webApi` at `/app/webApi` and `webClient` at `/app/webClient`.
3. [Runtime loading](../../webApi/src/infrastructure/config/environment.config.ts) resolves `webApi/.env.backend` from the source or compiled configuration module. [Frontend loading](../../webClient/config/load-public-config.ts) resolves `webClient/.env.frontend` relative to the loader module. The expected container paths are `/app/webApi/.env.backend` and `/app/webClient/.env.frontend`.
4. Both loaders accept files only in Local. They use Node's `util.parseEnv` without variable expansion. Process values win, including blanks. Conflicting file identities fail. An absent file is allowed if the process supplies all required values. Read or parse failures stop initialization. Use a Node version with `parseEnv` for file loading. Vite's automatic dotenv loading is disabled.

Keep secrets outside browser inputs, source control, build contexts and logs. Never put Migration credentials anywhere the Runtime process can read.

| Consumer | Required Compose inputs and ownership |
| --- | --- |
| Frontend | `FRONTEND_PORT=5173`, `PORT=4000`. Compose selects Local and constructs `VITE_API_URL` from the API port. The [frontend file](../../webClient/.env.frontend.example) is optional. |
| API | Compose sets Local, development and `PORT`. Supply the remaining Runtime inputs in [webApi/.env.backend](../../webApi/.env.backend.example). Remove obsolete database connection overrides from infrastructure configuration. |
| PostgreSQL | `DATABASE_NAME=doshka_local`, `DATABASE_USERNAME`, `DATABASE_PASSWORD` map to image initialization settings. `DATABASE_PORT` publishes internal port 5432. Initialization credentials do not establish Runtime or Migration privileges. |
| pgAdmin | `PGADMIN_EMAIL`, `PGADMIN_PASSWORD` and `PGADMIN_PORT` are required while this service is configured. Use separate Local administration credentials. |

Replace all angle-bracket placeholders. Use the fixed frontend and API ports and select distinct available PostgreSQL and pgAdmin host ports in 1–65535. All four services publish to IPv4 loopback. The runner validates the Compose inputs and the application validators enforce the browser and listener bindings. Changing initialization inputs does not provision roles in an existing persistent database.

## Local Docker commands

Run the npm commands from the repository root using Docker Compose and a Node.js version that provides `util.parseEnv`. The runner selects the `infrastructure` Compose project and the repository’s base file. It checks the active Docker context for a local Unix socket, pins that context, rejects `DOCKER_HOST`, `COMPOSE_*` overrides and non-Local application identities, and requires `DATABASE_NAME=doshka_local`. The Local socket is a prerequisite. Independently verify that it belongs to the intended Local daemon, especially if a socket is forwarded. Use one checkout at a time for this project on a daemon.

Choose the command for your installation mode. Managed setup creates its own settings and credential record. Completing setup does not enable manual-only helpers. Keep the installation ID and credential record intact.

| Command | Availability | Effect |
| --- | --- | --- |
| `npm run docker:dev` | Both | Starts the stack detached against the prepared database, including Mailpit for Managed Local. The migration overlay is excluded. |
| `npm run docker:stop` | Both | Takes down the containers and network. PostgreSQL, pgAdmin and managed Mailpit named volumes persist. |
| `npm run docker:ps` / `npm run docker:logs` | Both | Lists services / follows service logs. |
| `npm run docker:doctor` | Both | Reports Local prerequisite, configuration, and Docker metadata checks. |
| `npm run docker:setup` | Managed | Prepares or verifies Managed Local. Offers [interactive recovery](#recover-a-missing-managed-local-postgresql-volume) for a missing PostgreSQL volume. Migration and Runtime grants require separate approvals. |
| `npm run docker:setup -- --config-only` | Managed | Prepares managed configuration for a verified new installation. It only writes missing configuration and credential files. |
| `npm run docker:setup -- --provision-only` | Managed | Prepares managed PostgreSQL prerequisites and pgAdmin after exact-target confirmation. |
| `npm run docker:build` / `npm run docker:build:no-cache` | Both | Builds Local application images with the normal cache / with the cache disabled. |
| `npm run docker:db:start` | Manual only | Starts just PostgreSQL for separately authorized provisioning. |
| `npm run docker:db` | Manual only | Opens `psql` in the `database` service with its configured initialization login and database. Keep SQL within your authorized operation. |
| `npm run docker:webApi` / `npm run docker:webClient` | Manual only | Opens a shell in the selected running application service. |
| `npm run docker:pgAdmin` | Manual only | Opens the configured Local pgAdmin URL on macOS. |
| `npm run docker:migration:run` | Both | Runs the dedicated Migration service only after separate authorization and target verification. |
| `npm run docker:maintenance:remove-volumes` | Manual only | Deletes both named volumes after separate authorization and interactive confirmation. |

Compose now derives container names from the project and service names. Use service keys for shell and diagnostics. Before adopting these commands, check the existing stack and volume ownership using the approved old context and Compose project. The previous default project was `infrastructure`. Its `infrastructure_db_data` and `infrastructure_pgadmin_data` volumes are reused when their ownership matches. If you previously used a different project name or checkout, stop and identify its volumes and recovery path before starting the new project. Moving data to a new project is a separate operation. The new project can start with empty volumes if it cannot see the old ones.

### Diagnose the Local stack

Run `npm run docker:doctor` from the repository root, including on a new checkout before creating Local configuration. It checks the Node configuration parser, Docker CLI and Compose availability, the selected Docker socket, and Linux daemon reachability. It reports missing infrastructure and Backend settings files, infrastructure setting errors, and configured port conflicts with other Docker projects when publication metadata is available. It also reports the expected Compose volume labels, container state, and any reported container health.

Resolve each `BLOCKED` item before retrying. A blocked check returns a nonzero exit code. Absent volumes and stopped or absent containers are informational. Docker metadata cannot establish daemon or volume ownership, host-wide port availability, or database authentication and schema readiness. Doctor reports these checks as `UNVERIFIED`. It does not connect to application services or the database.

### Managed Local setup contract

For a verified new Local installation, run `npm run docker:setup` in a terminal, review the separate confirmations, then run `npm run docker:dev`. Setup can fetch missing PostgreSQL and pgAdmin images and build the initial Migration artifact. It prepares the database and pgAdmin without starting the API or frontend. An already-ready managed installation verifies its catalog and Runtime access without reapplying migrations or grants. Existing manual installations continue to use `npm run docker:dev` and the [operator provisioning procedure](database-role-provisioning.md#provision-a-fresh-database).

Use full setup without flags for missing-volume recovery. `--config-only` prepares managed files on a verified empty Local target. `--provision-only` prepares PostgreSQL prerequisites and pgAdmin before schema preparation. On a known post-migration installation, use full setup to verify or continue rather than rerunning the prerequisite-only phase.

- The managed store uses owner-only per-user files under `$HOME/.doshka/local`, outside the checkout. The record is keyed by the daemon and Compose project and contains a random installation ID bound to the checkout and Local database. The ignored infrastructure file contains the ID and non-secret settings. Use the Linux filesystem inside WSL 2 with Docker Desktop Linux containers. Permission-protected files are approved for Local-only credentials without mandatory encryption at rest. Existing files and credentials are never silently overwritten or rotated.
- [Managed Compose bindings](../../infrastructure/docker-compose.managed.yml) scope Admin and pgAdmin bootstrap secrets to their respective services and the fixed managed Runtime file to the Backend. The Migration credential is separate and reserved for the one-shot process. Managed build commands use the common Compose file and a restricted Docker environment without managed credentials. Keep credential values out of logs, tracked files, process arguments, and build inputs.
- Setup may provision a verified fresh Local environment, replace a confirmed missing PostgreSQL volume or resume a recognized partial state after explicit operator approval for privileged database changes. Prepared environments require no changes. Unknown, conflicting, and legacy states require operator-led review and recovery. Setup cannot adopt environments, repair credentials, reset databases, or delete volumes automatically.
- Setup may invoke the existing one-shot Migration service after separate, explicit operator confirmation of the exact Local target and reviewed migration batch. The approved manifest must correspond to the same built artifact that executes the migration. The standalone Migration command remains available. Routine `docker:dev` startup never runs migrations.

If publishing the checkout configuration was interrupted after the private record was created, rerun config-only setup on the same verified empty daemon and project to reuse the record. Setup checks for an unresolved record for the checkout before creating one and stops if that record belongs to a different Docker target. A shared lock serializes record discovery and publication across targets. For a missing or damaged record, unsafe permissions, a mismatched installation, or a lock that persists after confirming no setup is running, stop and use the [operator recovery procedure](database-role-provisioning.md#recover-from-a-failed-transition). Preserve the remaining files and volumes while the owner reviews the state. Do not recreate credentials from an incomplete record or clear a lock while another setup may be running.

### Recover a missing Managed Local PostgreSQL volume

Use this procedure if you intentionally deleted `infrastructure_db_data` or all Managed Local volumes and still have the original checkout and managed settings. **Recovery creates an empty database.** The checkpoint archive contains no database rows. If you need the previous data or did not expect the volume to be missing, cancel, verify the original Docker context and daemon, and seek [operator help with restoration](database-role-provisioning.md#recover-from-a-failed-transition).

1. From the repository root, run `npm run docker:setup` in an interactive terminal without flags. Leave the checkout settings, private credentials and checkpoints in place. Avoid concurrent Docker or setup operations.
2. Check the displayed context, socket, daemon, project, installation ID, previous cluster and volume against the intended Local installation. Setup offers recovery only after verifying the installation and confirming volume absence. It can preserve compatible pgAdmin and Mailpit volumes. It cannot restore registrations or messages from deleted volumes.
3. To cancel before any replacement work, press Ctrl+C or leave the answer blank. Setup leaves the installation metadata and resources unchanged. To proceed, type the exact `recover <digest>` phrase displayed for this target. This single approval covers archival and replacement provisioning, including PostgreSQL, pgAdmin, restricted roles, the UUID extension and prerequisite grants.
4. Review the [initial migration](#review-the-managed-initial-migration) and Runtime grants separately. Approve each only after verifying its scope. Setup checks the replacement cluster, migration history and Runtime access before reporting success.
5. Run `npm run docker:setup` again to verify the prepared installation. It should complete without another recovery prompt or repeated migrations. Run `npm run docker:dev`, then `npm run docker:ps` to check the services. Register a new account if needed. If Mailpit retained old messages, use the newest verification email.

Setup keeps the installation ID, credentials and checkout settings. It archives the previous provisioning intent, cluster identity and any migration checkpoint in an owner-only file under `$HOME/.doshka/local/recovery/`. Setup verifies the replacement volume’s ownership and recovery label before starting PostgreSQL. You do not need to manage the archive or delete any files.

#### If setup stops

- **Interrupted after approval or declined a later step.** Completed work remains in place. Verify the same target and rerun `npm run docker:setup` without flags. Setup checks the pending archive and remaining checkpoints. It may request fresh approval to continue. For uncertain migration results, [review the migration state](#review-the-managed-initial-migration) first.
- **Volume present with a different identity, Docker inspection failed or metadata inconsistent.** Preserve all resources and check the original checkout, Docker context and daemon. Setup refuses to adopt an unexpected volume. Do not delete a volume or edit a checkpoint to force recovery.
- **Conflicting containers or a persistent lock.** Stop competing work and identify the project resources with the operator. Even stopped application or pgAdmin containers can block recovery. Managed `docker:stop` can refuse shutdown when the database pin cannot be verified. Follow [operator recovery](database-role-provisioning.md#recover-from-a-failed-transition) if the conflict remains.

For a healthy database where you only want to clear application records, use the separate [Managed Local reset procedure](#reset-managed-local-application-data).

### Review the managed initial migration

Setup inspects the compiled manifest from the built image with networking disabled. Review the Local target, immutable image ID, manifest, expected history, and pending migration shown in the prompt. The one-shot service checks the same scope under the migration lock before DDL. Setup applies only the reviewed initial batch. It separately asks for approval of the Runtime table grants after verifying the application objects and migration history.

If a run stops before the initial migration is applied, use the original verified target and artifact and give fresh migration approval. If migration committed but Runtime grants are absent, setup verifies the committed history and asks only about the grants. An unknown history, incompatible artifact, or unexpected catalog state requires operator review. Setup never repairs it automatically.

Use `npm run docker:dev` daily. Managed startup checks the retained PostgreSQL volume and cluster, current checkout migration history, schema, and effective Runtime privileges before starting the API and frontend. It never builds a Migration image, executes migrations, or changes privileges. `npm run docker:stop` preserves all three named volumes, including the captured emails in `mailpit_data`. Later reviewed migrations use the separate `npm run docker:migration:run` command. Review any grants needed by later application objects separately.

### Prepare managed PostgreSQL and pgAdmin

With the approved PostgreSQL and pgAdmin images already available, run `npm run docker:setup -- --provision-only` from a terminal. Review the context, socket, daemon, installation, database, and proposed operations before confirming. Setup verifies that the managed volume and cluster match the recorded identity, then checks the catalog and prepares only missing prerequisites on a verified fresh cluster. It starts PostgreSQL and pgAdmin only. A completed run reports **PostgreSQL prerequisites and pgAdmin prepared** while the application schema is still pending.

On a recognized retry, setup verifies the previous phase from Docker metadata and database catalogs. It does not reapply verified role changes or replace existing pgAdmin registrations. A first-launch pgAdmin preset uses the administrator identity PostgreSQL reported. It contains no password and does not import a password file. Credential errors, changed ownership, unexpected grants, or uncertain catalog state require the [operator recovery procedure](database-role-provisioning.md#recover-from-a-failed-transition).

Plaintext passwords reach PostgreSQL clients through a private input stream. The provisioning SQL is supplied separately, and psql's password command sends a verifier to PostgreSQL. Docker inspection of ordinary container configuration shows secret paths and identifiers. Local Docker daemon administrators, root, and authorized processes with access to the consuming container or its memory can still access credential material. Use only a trusted Local daemon and avoid raw process, secret-mount, or credential-store dumps.

### Use pgAdmin with a custom PostgreSQL username

For managed installations, open the configured loopback pgAdmin URL in a browser. Setup generates the registration using the verified administrator identity.

For manual installations, open Local pgAdmin after starting the prepared stack. The preloaded `doshka_db` registration uses `doshka_admin`. If you initialized PostgreSQL with a different administrator username, update the registration before connecting.

If you already have a pgAdmin volume, update the saved registration in place. Changing `DATABASE_USERNAME` in `infrastructure/.env` does not rename a role in the existing PostgreSQL cluster or change the saved pgAdmin registration. Use the approved Local administrator role that actually exists on that cluster. Keep the existing volume and other registrations.

1. In pgAdmin, select `doshka_db` or the saved registration for this Local database. Disconnect it if it is connected, then open **Properties** from the server's context menu.
2. On the **Connection** tab, set **Host name/address** to `database`, **Port** to `5432`, **Maintenance database** to `doshka_local`, and **Username** to your Local PostgreSQL administrator role. On the **Parameters** tab, keep **SSL mode** set to `Disable` for this private Local service network.
3. Save the registration. If pgAdmin has a password saved for the previous username, select **Clear Saved Password** for this registration. Select **Connect Server**, enter the administrator password at the prompt, and leave **Save Password** unchecked. [pgAdmin connection instructions](https://www.pgadmin.org/docs/pgadmin4/latest/connect_to_server.html) · [Server dialog fields](https://www.pgadmin.org/docs/pgadmin4/latest/server_dialog.html)

### Reset Managed Local application data

**This permanently deletes all users, registrations, database-backed tokens and sessions in the verified Managed Local database.** Save any data you need first. Use this command only on a completed Managed Local installation with current migrations and valid role grants. Manual Local, Test and Production targets are unsupported.

1. Stop the application with `npm run docker:stop` if it is running. Close other database writers and finish any maintenance.
2. Run `npm run docker:reset` from the repository root in an interactive terminal. Review the Docker context, installation, database, cluster, volume and deletion scope. Type the exact displayed phrase to approve. Any other answer cancels before service startup or data changes. There is no unattended mode.
3. After confirmation the command starts PostgreSQL if necessary and checks schema history and access. It clears `public."user"`, `public.user_token` and `public.auth_session` in one transaction, checks that they are empty before commit and verifies history and logins afterward. PostgreSQL stays running.
4. Run `npm run docker:dev` and register again. You can reuse a previous email address. Mailpit retains old messages, so open the newest verification email. Previous verification and password recovery links no longer have matching database records.

Reset deletes stored authentication sessions and keeps the signing credentials. Previously issued stateless access JWTs may remain valid until expiration because the JWT strategy checks the signature and expiration without looking up the session.

Reset preserves installation checkpoints, configuration, credentials, schema, migration history, grants, images, volumes and pgAdmin settings. Each reset requires fresh confirmation. Cancellation leaves the state at invocation unchanged. A failure after approval can leave PostgreSQL running.

- For pending migrations, follow [the reviewed migration procedure](#apply-a-reviewed-migration) separately. For incomplete setup, review [Managed Local setup](#managed-local-setup-contract). Reset never provisions roles, applies migrations or repairs drift.
- Reset requires migration history to match the checkout and currently accepts only `InitSchema1772654285985`. The [readiness checks](../../infrastructure/postgres/local-schema-state.sql) verify object ownership, role privileges, the expected public table and index counts, the migration sequence and the token enum. They also check application column names and order, primary key presence and foreign keys from both dependent tables to the user table.
- These checks can miss changes to column types, defaults, index definitions and unique constraints. For example, a missing UUID default can pass readiness checks and still prevent registration. If you suspect schema drift, review the schema before confirming deletion. Review the reset scope and tests when adding migrations.
- If identity or privileges differ, preserve the volumes and follow [operator recovery](database-role-provisioning.md#recover-from-a-failed-transition). Never remove installation metadata to bypass a check.
- A transaction error before commit rolls back deletion. If confirmation of commit is lost, inspect application data and locks before retrying. If post-commit verification fails, deletion has committed. Verify the target, history and role access before restarting.

### Remove Local volumes

`docker:reset` only clears Managed Local application data. The former `docker:stop:volumes` command remains unavailable. Managed installations reject volume removal through the runner. Preserve the volumes and follow [operator recovery](database-role-provisioning.md#recover-from-a-failed-transition). For manual installations, use `npm run docker:maintenance:remove-volumes` only with separate destructive-operation authorization. Verify the context, project, volume ownership and impact. Back up the data you need and verify that you can restore it before proceeding. The command requires an interactive terminal and asks you to type both project volume names in an exact confirmation phrase. It takes the stack down and deletes its PostgreSQL and pgAdmin volumes.

If a Managed Local PostgreSQL volume is already missing, follow [interactive recovery](#recover-a-missing-managed-local-postgresql-volume) to start empty. To recover data, restore the approved backups to the intended Local project and check schema compatibility and role grants. For recreation, use the [fresh database provisioning procedure](database-role-provisioning.md), including separately authorized provisioning and migration, and reconfigure pgAdmin as needed. Start the prepared stack explicitly after either procedure.

## Trusted policies

Candidate settings describe the requested target. Independently reviewed policies authorize it. Never build a policy by parsing the candidate URL or copying environment labels.

- **Local** uses reviewed [database](../../webApi/src/infrastructure/config/policies/local-database.policy.ts), [browser](../../webApi/src/infrastructure/config/policies/local-origin.policy.ts) and [frontend API](../../webClient/config/origin.policy.ts) policies.
- **Test** requires independently provisioned disposable resource descriptors, including the connection purpose, database endpoint, role, transport, exact origins and reserved Production domain. Test rejects Local targets and the reserved browser domain and its subdomains. The non-routable build fixture below authorizes only its exact synthetic API origin.
- **Production** requires protected deployment metadata. The owner-supplied baseline is `https://doshka.app` for the frontend and `https://api.doshka.app` for the API. These are unverified deployment expectations. No WWW alias or Preview is approved.

Runtime and Migration entry points currently have no external policy distributor. Missing Test or Production policies block initialization. Vite provides Local policy and a Test build fixture only. Supplying a Production label or URL cannot enable a Production build.

## Database connections

| Process | Required sensitive input | Local role | Forbidden credential |
| --- | --- | --- | --- |
| [Runtime](../../webApi/src/infrastructure/config/runtime.config.ts) | `DATABASE_URL` | `doshka_runtime` | `MIGRATION_DATABASE_URL` |
| [Migration](../../webApi/src/infrastructure/config/migration.config.ts) | `MIGRATION_DATABASE_URL` | `doshka_migration` | `DATABASE_URL` |

The [Migration example](../../webApi/.env.migration.example) is a reference only. Supply dedicated process bindings outside mounted workspaces. No file loads automatically. Exclude Runtime signing keys, mail settings and frontend origins.

Both processes require a complete `postgres` or `postgresql` URL with explicit user, password, host, port and database. Encode special characters. Local requires `database:5432` and `doshka_local`. No published host port or administration role is approved for Local application connections. See [database role provisioning and recovery](database-role-provisioning.md) for grant requirements, fresh setup, transition and outstanding live verification.

- `DATABASE_SSL` is required. Use exactly `false` on the approved private Local service network, the trusted boolean for Test and `true` for Production. TLS requires a named host and certificate-chain and hostname verification. Remove [driver environment overrides](../../webApi/src/infrastructure/config/database.config.ts), including inherited PostgreSQL connection settings. Never disable TLS verification.
- Unset `NODE_PG_FORCE_NATIVE` for both Runtime and Migration. The driver treats nonempty strings such as `false` and `0` as enabled. Validation also rejects an empty value. The [disposable transport checks](../../webApi/test/database/README.md#verify-transport) cover the configured JavaScript driver on both paths when authorized to run.
- Omit `DATABASE_SYNCHRONIZE` or set it to exactly `false`. Both consumers disable synchronization, automatic migrations, and automatic extension installation. The initial schema requires `uuid-ossp`. A separately authorized provisioning step must make it available before applying the migration to an empty database.
- Omit URL parameters. Only a verified TLS policy explicitly permitting the single parameter `sslmode=require` can accept it. Driver options use structured fields. Mandatory `channel_binding=require` is unsupported and blocks the existing Neon configuration. Do not strip the requirement to bypass validation.

### Apply a reviewed migration

Use `npm run migration:run -w webApi` from a dedicated Migration process on the approved Local service network, with the compiled Backend artifact for the reviewed revision. Obtain separate authorization for the exact target and migration batch before running it. Verify the service endpoint and volume identity independently of the connection URL. Supply only the dedicated process bindings described above. The command accepts no arguments. The standalone command supports Local. Disposable Test needs a trusted fixture policy and a same-session fixture check. Production execution remains blocked.

For managed installations, finish initial setup before using `npm run docker:migration:run` for later reviewed batches. The runner supplies the dedicated Migration credential from the managed store.

For manual installations, `npm run docker:migration:run` from the repository root builds the reviewed Backend source and runs the compiled command in a one-shot Compose service. Start and verify the selected database independently first. Use the same Local Compose project and base interpolation settings used for that database. Bind `MIGRATION_DATABASE_URL` from the approved secret store only to the operator's dedicated invocation. Compose mounts it as a service secret and the launcher passes it to the compiled command. Keep it out of Compose dotenv files, Runtime bindings and mounted workspaces. The one-shot service uses the built artifact and removes its container on exit. Check the exit status before granting access or starting the API.

The command checks the connected database, login and effective role, and access to the `public` application schema. The login must have scoped schema privileges without database ownership, role memberships, cluster administration authority or RLS bypass. The command takes a transaction-scoped advisory lock before invoking TypeORM. The transaction covers both migration history initialization and the pending migration batch. Competing runs of this command fail while that lock is held. Coordinate other schema tools separately. Migrations requiring work outside the transaction need a separately reviewed execution plan.

If the command fails, pause rollout and competing schema work. Record the approved revision, target, last confirmed phase and redacted outcome. Check actual schema, ownership and migration history before retrying, especially after a disconnect or uncertain commit. Verify that any rollback restored the expected state. If changes persisted, the state is uncertain, or a non-reversible change is involved, obtain approval for a reviewed forward repair or a rehearsed restore with reconciliation of later writes. Verify schema, history, grants and application compatibility before resuming. Application rollback carries no database recovery authorization. See [database recovery](database-role-provisioning.md#recover-from-a-failed-transition) and [ADR-014](../adr/ADR-014-releases.md).

Use `migration:create` and `migration:generate` only as separately authorized authoring operations. For history inspection, use an approved read-only query against the intended database. TypeORM's raw `migration:show` can initialize the history table.

## HTTP, authentication and mail

| Input | Contract |
| --- | --- |
| `PORT` | Required decimal integer 1–65535. Local requires 4000. |
| `FRONTEND_ORIGIN` | Required exact frontend origin for credentialed CORS and email links. Local uses `http://localhost:5173`. Omit `FRONTEND_ORIGIN_WWW`. |
| `VITE_API_URL` | Required public API origin. Local uses `http://localhost:4000`. The client appends `/api`. Only this key and `VITE_APP_ENV` are approved public inputs. |
| `COOKIE_SECURE` | Required literal `true` or `false` matching the trusted policy and frontend scheme. False locally and true in Production. |
| `COOKIE_DOMAIN` | Omit for host-only cookies. Only Production may specify a domain matching both the policy's approved cookie scope and API host. |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Required distinct, independently generated signing secrets with at least 32 bytes each. Never reuse signing material across environments. |
| `JWT_EXPIRES_IN` | Required. Use `15m` or `900s`. |
| `JWT_REFRESH_EXPIRES_IN` | Required. Use `24h`, `1d`, `1440m` or `86400s`. This transitional lifetime also sets initial stored expiry and cookie age. It does not enforce inactivity. |
| `EMAIL_FROM` | Required sender address except in fake mode, which defaults to `sender@example.invalid`. Outside Production, any supplied sender must end in `.invalid`. |
| `RESEND_API_KEY` | Required only for Production delivery. Forbidden in Local and Test, even if empty. Omit `RESEND_BASE_URL` and `RESEND_USER_AGENT` everywhere. |

Use canonical HTTP or HTTPS origins without credentials, paths, trailing slashes, queries, fragments or wildcards. Production requires HTTPS. Browser verification remains pending for the intended topology, cookie delivery and clearing, credentialed CORS and CSRF protections. Follow the [browser security requirements](../architecture/security-architecture.md#browser-abuse-protection-and-security-events).

## Inspect Local authentication email

### Managed Local inbox

Run `npm run docker:dev` on a prepared installation and open [Mailpit](http://localhost:8025). The first start can download the pinned image. Startup waits for Mailpit before starting the applications. Managed configuration already selects `MAIL_MODE=capture` and a synthetic sender. No SMTP credentials or extra settings are needed.

Use synthetic accounts only. The inbox has no login and anyone with local access can read authentication links. The UI binds to `127.0.0.1:8025`. The API uses `mailpit:1025` on the Compose network. SMTP is unpublished and there is no relay or live delivery fallback. Search by recipient or subject, switch between HTML and text, and delete messages after testing. Keep message content and proof URLs out of logs, screenshots and shared evidence.

The `mailpit_data` volume stores the mailbox across `npm run docker:stop` and `npm run docker:dev`. Mailpit's default message limit applies. Existing temporary files are not imported.

### Manual Local capture

For a manually configured API, before starting against an approved Local database, set `MAIL_MODE=capture` and use a synthetic `EMAIL_FROM` such as `sender@example.invalid`. Unset the Resend settings. Use a synthetic account such as `person@example.invalid` for signup or an existing synthetic Local account for password recovery. The API startup log identifies the `Email capture directory`. Each successfully captured message is stored as a private JSON file named for its delivery ID. Its fields are `from`, `to`, `subject`, and rendered `html`.

For manual Compose installations, run `npm run docker:webApi` from the repository root. In that shell, use `ls` on the logged directory and open the selected `.json` file locally. For a host process, inspect the logged path on the host. Check the message subject and confirm the link targets your approved Local frontend before opening it. Keep message contents and proof links out of shared logs, screenshots, reports, and Git.

Manual capture has no listener, forwarding, or provider client. Normal application shutdown removes the mailbox. After a crash, check the logged directory belongs to the stopped API instance, then remove that directory or discard its stopped container. Keep temporary mailboxes private throughout their lifetime.

### Local Compose email smoke test

Obtain authorization to start the services and write synthetic auth records. Before starting, verify the revision, container and port isolation, volume ownership, and the identity of the Local database at `database:5432/doshka_local`. Confirm that the reviewed schema is already applied and that `doshka_runtime` has the [required effective privileges](database-role-provisioning.md#role-and-grant-requirements) on that target. If the schema needs preparation, follow the separately authorized Migration procedure. Start the prepared stack with `npm run docker:dev`.

1. On Managed Local, check `npm run docker:ps` and `npm run docker:doctor`. Verify that only the UI is published for Mailpit, on IPv4 loopback. Open the inbox.
2. Sign up at [the Local frontend](http://localhost:5173) with a unique synthetic `.invalid` address. Search for the recipient. Inspect the confirmation email in HTML and text, then follow its Local link and confirm the account.
3. Request password recovery for the same account. Check the separate reset message in both views, follow its link, reset the password and verify sign-in.
4. Run `npm run docker:stop` then `npm run docker:dev`. Confirm both messages remain searchable. Delete the synthetic messages and verify their removal. Check that application diagnostics contain no bodies or tokens.
5. For a manual installation, use the temporary files instead. After a graceful API shutdown verify the old mailbox is removed. Restart and verify a new empty mailbox and successful capture. A forced shutdown is inconclusive for cleanup.

## Container build inputs

Both application services in [Compose](../../infrastructure/docker-compose.yml) build the `development` target from the repository root. This keeps npm workspace installs on the shared lockfile. Each Dockerfile has its own [API](../../infrastructure/docker/webApi.Dockerfile.dockerignore) or [Frontend](../../infrastructure/docker/webClient.Dockerfile.dockerignore) allowlist. Docker uses the matching file in place of the [root fallback](../../.dockerignore). Review the relevant Dockerfile, its allowlist, the fallback and the boundary test together when adding a source format, asset or build setting.

Allow only the manifests, build configuration, sources and assets the image needs. Keep local dotenv files, registry credentials, pgpass files, private keys, credential directories and generated trees outside the context. Keep approved public Frontend build settings separate from server and Migration credentials. The development images require no build secrets. If a future approved build needs credentials, use a BuildKit secret mount scoped to the consuming instruction and keep its contents out of outputs, layers, caches and logs. Build arguments, image environment variables and copied files are unsuitable for secrets.

Compose interpolation and development bind mounts are runtime inputs. Docker ignore rules do not filter those mounts. Keep host files available through the mounts limited to the configuration each service is meant to read. The tracked pgAdmin credential-file path requires owner-side classification. Its exclusion from a build does not establish the status of its contents or earlier artifacts.

Run the boundary test with Node, Docker BuildKit, Compose and `tar` on a confirmed local Docker daemon. Set `CONTAINER_BUILD_DOCKER_SOCKET` to the local Unix socket. If Docker CLI plugins are installed outside the system plugin paths, set `CONTAINER_BUILD_CLI_PLUGINS` to their directory. Use an authorized environment for the public image and npm downloads.

```sh
node --test infrastructure/test/container-build-boundaries.test.cjs
```

The test stages application inputs under a temporary directory, adds synthetic credential files and resolves Compose with synthetic settings. It verifies both effective allowlists and the root fallback through BuildKit. It checks plain build output on stdout and stderr for the synthetic credential marker, including when Docker exits with an error. The test builds both application images without cache and inspects their configuration and saved layers before replacing them. It then rebuilds each service with cache enabled, confirms reuse of each dependency install step and inspects each resulting image. It starts only short-lived, network-disabled file-check containers. It does not run Compose startup, migrations or data services. Build artifacts use unique local image tags, printed by the test. Set `CONTAINER_BUILD_PROBE_ONLY=1` to check contexts without building the application images.

## Verify Test email

Use `APP_ENV=test`, `NODE_ENV=test`, and `MAIL_MODE=fake` for a Test runtime with independently approved disposable targets. A Nest test can resolve the internal `EMAIL_TRANSPORT` token from its fake module instance. Call `inspect()` to read captured messages, `failNextSend()` for a single failed delivery, and `reset()` to clear the mailbox and any queued failure. Successful fake deliveries are numbered sequentially within each mailbox. Use a fresh module instance per isolated test where possible. Test can also use `MAIL_MODE=capture` with a synthetic sender and a private temporary filesystem.

## Troubleshooting startup

- **Missing or incompatible setting** — Check the named input and its source. Do not print configuration objects or connection strings.
- **Capture unavailable** — For Managed Local, check Mailpit health and port 8025 with `npm run docker:doctor` and `npm run docker:ps`. Resolve port conflicts or image download failures and retry `npm run docker:dev`. Preserve the named volumes. For manual Local, check that the API process can create and write to its private temporary directory. A failed capture returns a delivery failure and writes a diagnostic without message content.
- **Migration cannot start** — Verify the Compose project, database health, private Migration binding and scoped privileges. Use the [one-shot Migration procedure](#apply-a-reviewed-migration) after approval. Keep synchronization disabled and preserve the existing volume.
- **Frontend loads but API requests fail** — Frontend readiness does not establish API readiness. Keep the approved origin and investigate the API failure.

## Focused verification

Use installed dependencies and a clean synthetic environment without developer credentials. From the repository root, the [PR checks](../../.github/workflows/pr-checks.yml) run these focused suites and build the frontend with an isolated public fixture.

~~~sh
npm run test:config -w webClient
npm run test -w webApi -- --runInBand --runTestsByPath \
  src/infrastructure/config/environment.config.spec.ts \
  src/infrastructure/config/database.config.spec.ts \
  src/infrastructure/config/runtime.config.spec.ts \
  src/infrastructure/config/migration.config.spec.ts \
  src/infrastructure/config/startup.spec.ts \
  src/infrastructure/config/typeorm-data-source.spec.ts \
  src/features/auth/utils/auth-config.spec.ts \
  src/infrastructure/email/email.module.spec.ts \
  src/features/auth/auth-email.spec.ts
VITE_APP_ENV=test VITE_API_URL=https://api.doshka.invalid npm run web:build
~~~

These checks use synthetic settings, a temporary mailbox, and mocks. Live provider delivery, TLS, resource identity, and container readiness require separate evidence. Keep the full HTTP suite out of routine verification until it has validated application registration, an isolated disposable HTTP Test harness, and explicit authorization to run. See the [HTTP suite evidence and Test isolation requirements](../testing/test-infrastructure-and-ci.md#repository-evidence).

### Verify frontend artifact contents

From the repository root, use the installed workspace dependencies to run the local artifact check.

~~~sh
node --test webClient/test/artifact-boundary.test.cjs
~~~

The test stages tracked Frontend inputs in a temporary directory, runs the configuration suite, and builds with the synthetic Test origin. It checks the complete output for synthetic server and dotenv values, checks built JavaScript for the approved API origin, and confirms that an unexpected `VITE_` setting fails before a new output directory is published. A test-only browser module makes Vite's environment object observable in the emitted code. The test uses a fresh child environment and removes its temporary inputs and artifacts afterward.

For a development image smoke check, use a locally verified Frontend image from the [container build test](#container-build-inputs). Run its development command with an isolated container network, no published ports or host mounts, and only `VITE_APP_ENV=local`, `VITE_API_URL=http://localhost:4000`, and `FRONTEND_PORT=5173` as application inputs. From inside the container, request `http://127.0.0.1:5173/` and its entry module. Expect the HTML mount point and a successful JavaScript response. The check requires no Backend, database or migration process.
