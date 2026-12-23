# DSH-39 PostgreSQL fixture

This fixture is for the DSH-39 checks. Startup, role provisioning, migration execution, database writes, and teardown require separate authorization.

Use the dedicated Compose file with an empty interpolation file and a fresh 24-character lowercase hexadecimal `DSH39_RUN_ID`. Supply three independently generated 64-character lowercase hexadecimal synthetic passwords through the launching process. Keep them out of logs and files in the repository. The Compose project name and database name derive from the run ID. Confirm the isolated Docker context and project identity before starting or disposing of anything. The fixture uses tmpfs, read-only fixture mounts, and a Docker-assigned loopback port. It has no persistent data to recover. A stopped instance must be replaced with a fresh run.

The database container receives all three synthetic credentials for initialization. Runtime and Migration clients receive only their respective credential and an independently checked target descriptor. Resolve the loopback port from the verified project and check the expected database and role. Never pass the Compose interpolation environment to either client.

1. The image invokes `init.sh` during first initialization. The bootstrap SQL keeps database and extension ownership with the fixture administrator, gives Migration schema creation privileges, and grants Runtime schema usage with no table access at this stage.
2. After an authorized Migration run creates the application tables, invoke `/bin/sh /dsh39/provision.sh grants` inside the verified database container. It requires the bootstrap marker and Migration-owned application tables before granting Runtime access. The migration history receives no Runtime grant.
3. Before authorized teardown, match the running PostgreSQL service and its project to the run ID. Scope cleanup to that project.

Run `npm run test:database-fixture -w webApi` to check preflight behavior with stub commands. This check does not start PostgreSQL or validate server-side SQL.
