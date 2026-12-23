# Disposable PostgreSQL role fixture

This fixture verifies PostgreSQL role separation and application database access. Startup, role provisioning, migration execution, database writes, and teardown require separate authorization.

Use the dedicated Compose file with an empty interpolation file and a fresh 24-character lowercase hexadecimal `DB_FIXTURE_RUN_ID`. Set `DB_FIXTURE_ADMIN_PASSWORD`, `DB_FIXTURE_RUNTIME_PASSWORD`, and `DB_FIXTURE_MIGRATION_PASSWORD` in the launching process to three independently generated 64-character lowercase hexadecimal synthetic passwords. Keep them out of logs and files in the repository. The Compose project name and database name derive from the run ID. Confirm the isolated Docker context and project identity before starting or disposing of anything. The fixture uses tmpfs, read-only fixture mounts, and a Docker-assigned loopback port. It has no persistent data to recover. A stopped instance must be replaced with a fresh run.

The database container receives all three synthetic credentials for initialization. Runtime and Migration clients receive only their respective credential and an independently checked target descriptor. Resolve the loopback port from the verified project and check the expected database and role. Never pass the Compose interpolation environment to either client.

1. The fixture stages the read-only bind-mounted init hook as a regular, non-executable file inside the container so the image entrypoint sources it during first initialization. The bootstrap SQL keeps database and extension ownership with the fixture administrator, gives Migration schema creation privileges, and grants Runtime schema usage with no table access at this stage.
2. After an authorized Migration run creates the application tables, invoke `/bin/sh /db-fixture/provision.sh grants` inside the verified database container. It requires the bootstrap marker and Migration-owned application tables before granting Runtime access. The migration history receives no Runtime grant.
3. Before authorized teardown, match the running PostgreSQL service and its project to the run ID. Scope cleanup to that project.

Run `npm run test:database-fixture -w webApi` to check preflight behavior with stub commands and verify fixture spec selection. The `test:database-live` command requires exactly one listed spec path per invocation. These offline checks use stubs and apply no server-side SQL.

## Verify roles and application operations

After separate operational authorization, verify the running fixture and resolve its published loopback port. For each process set `APP_ENV=test`, `NODE_ENV=test`, `DATABASE_SSL=false`, `DB_FIXTURE_ENABLE_LIVE=1`, and the verified `DB_FIXTURE_RUN_ID` and `DB_FIXTURE_PUBLISHED_PORT`. Supply only the named connection URL in each phase. Leave the three provisioning password variables unset in both client processes. The live opt-in is a test guard. Operational approval must come from the owner.

1. On an empty fixture, bind only `MIGRATION_DATABASE_URL` and run `npm run test:database-live -w webApi -- test/database/migration.live-spec.ts`. This uses the existing Migration validator and TypeORM migration executor for the reviewed initial migration. It verifies the fixture identity on the session before executing the migration and checks object ownership after execution.
2. Apply the fixture's grants phase. Bind only `DATABASE_URL` and run `npm run test:database-live -w webApi -- test/database/runtime.live-spec.ts`. This initializes the real Backend module with fake email and invokes the auth and cleanup services without opening an HTTP listener. Denial probes run in separate rolled-back transactions.
3. With transition authorization, invoke `/bin/sh /db-fixture/provision.sh transition` in the verified database container. The rehearsal temporarily reproduces shared administrator ownership in one transaction, restores Migration ownership and the explicit Runtime grants, and compares rows, migration history, constraints, column nullability and indexes before committing. It checks final ownership of the tables, token enum and migration history sequence.
4. After the transition, repeat the Runtime check with only `DATABASE_URL`. In a separate process with only `MIGRATION_DATABASE_URL`, run `npm run test:database-live -w webApi -- test/database/migration-transition.live-spec.ts`. It verifies the Migration session, reads migration history, and rolls back a probe alteration to an application table. Execute these checks only with the required authorization for the disposable fixture.

For offline verification, run `npm run test:database-live -w webApi -- test/database/live-target.spec.ts`. That spec uses synthetic bindings and a stub query.

## Verify transport

Use the base Compose file for a server without TLS. For a TLS server, add `compose.tls.yml` after it and set `DB_FIXTURE_TLS_DIRECTORY` to a private directory outside the repository containing only a synthetic `server.crt` and `server.key`. Use a disposable CA kept outside that directory. The TLS override allows TCP authentication only over TLS. An authorized operator must verify the Docker project, run ID, port, and certificate inputs for each fresh fixture.

In separate client processes, run `npm run test:database-live -w webApi -- test/database/runtime-transport.live-spec.ts` with only `DATABASE_URL`, and the same command with `test/database/migration-transport.live-spec.ts` and only `MIGRATION_DATABASE_URL`. Keep the usual fixture identity inputs and live opt-in. Supply the corresponding role in the URL, use the port published by that run, and leave fixture provisioning credentials and TLS directory bindings unset in both clients. These probes need the initialized roles and fixture marker. They apply no migrations.

| `DB_FIXTURE_TRANSPORT_CASE` | Server                                                                                  | Client                                                                                                  |
| --------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `plaintext`                 | Base fixture                                                                            | `127.0.0.1`, `DATABASE_SSL=false`                                                                       |
| `trusted`                   | TLS fixture with a leaf signed by the disposable CA and SAN `DNS:localhost`             | `localhost`, `DATABASE_SSL=true`, launch Node with `NODE_EXTRA_CA_CERTS` pointing to the CA certificate |
| `untrusted-issuer`          | Same valid TLS fixture, serving the leaf only                                           | Same TLS inputs with `NODE_EXTRA_CA_CERTS` unset and the disposable CA absent from ambient trust        |
| `wrong-hostname`            | Fresh TLS fixture with a leaf signed by the same CA and SAN `DNS:wrong.example.invalid` | Same client bindings as the trusted case, updated for the new run                                       |
| `tls-unavailable`           | Base fixture                                                                            | `localhost`, `DATABASE_SSL=true`                                                                        |

Use only loopback resolution for `localhost`. Successful connections verify the server-side transport and fixture identity. Failed cases require the specific trust, hostname, or TLS-negotiation error. Use `test/database/fixture-transport.spec.ts` with the same test command for offline checks of both entry-point options and the fixture policy.
