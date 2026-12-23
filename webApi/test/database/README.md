# Disposable PostgreSQL role fixture

This fixture verifies PostgreSQL role separation and application database access. Startup, role provisioning, migration execution, database writes, and teardown require separate authorization.

Use the dedicated Compose file with an empty interpolation file and a fresh 24-character lowercase hexadecimal `DB_FIXTURE_RUN_ID`. Set `DB_FIXTURE_ADMIN_PASSWORD`, `DB_FIXTURE_RUNTIME_PASSWORD`, and `DB_FIXTURE_MIGRATION_PASSWORD` in the launching process to three independently generated 64-character lowercase hexadecimal synthetic passwords. Keep them out of logs and files in the repository. The Compose project name and database name derive from the run ID. Confirm the isolated Docker context and project identity before starting or disposing of anything. The fixture uses tmpfs, read-only fixture mounts, and a Docker-assigned loopback port. It has no persistent data to recover. A stopped instance must be replaced with a fresh run.

The database container receives all three synthetic credentials for initialization. Runtime and Migration clients receive only their respective credential and an independently checked target descriptor. Resolve the loopback port from the verified project and check the expected database and role. Never pass the Compose interpolation environment to either client.

1. The image invokes `init.sh` during first initialization. The bootstrap SQL keeps database and extension ownership with the fixture administrator, gives Migration schema creation privileges, and grants Runtime schema usage with no table access at this stage.
2. After an authorized Migration run creates the application tables, invoke `/bin/sh /db-fixture/provision.sh grants` inside the verified database container. It requires the bootstrap marker and Migration-owned application tables before granting Runtime access. The migration history receives no Runtime grant.
3. Before authorized teardown, match the running PostgreSQL service and its project to the run ID. Scope cleanup to that project.

Run `npm run test:database-fixture -w webApi` to check preflight behavior with stub commands. This check does not start PostgreSQL or validate server-side SQL.

## Verify roles and application operations

After separate operational authorization, verify the running fixture and resolve its published loopback port. For each process set `APP_ENV=test`, `NODE_ENV=test`, `DATABASE_SSL=false`, `DB_FIXTURE_ENABLE_LIVE=1`, and the verified `DB_FIXTURE_RUN_ID` and `DB_FIXTURE_PUBLISHED_PORT`. Supply only the named connection URL in each phase. Leave the three provisioning password variables unset in both client processes. The live opt-in is a test guard. Operational approval must come from the owner.

1. On an empty fixture, bind only `MIGRATION_DATABASE_URL` and run `npm run test:database-live -w webApi -- test/database/migration.live-spec.ts`. This uses the existing Migration validator and TypeORM migration executor for the reviewed initial migration. It verifies the fixture identity on the session before executing the migration and checks object ownership after execution.
2. Apply the fixture's grants phase. Bind only `DATABASE_URL` and run `npm run test:database-live -w webApi -- test/database/runtime.live-spec.ts`. This initializes the real Backend module with fake email and invokes the auth and cleanup services without opening an HTTP listener. Denial probes run in separate rolled-back transactions.
3. With transition authorization, invoke `/bin/sh /db-fixture/provision.sh transition` in the verified database container. The rehearsal temporarily reproduces shared administrator ownership in one transaction, restores Migration ownership and the explicit Runtime grants, and compares complete synthetic rows and migration history before committing. Repeat the Runtime check to confirm access after the transition.

For offline verification, run `npm run test:database-live -w webApi -- test/database/live-target.spec.ts`. That spec uses synthetic bindings and a stub query.
