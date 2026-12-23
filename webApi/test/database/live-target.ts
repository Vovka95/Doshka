import { DataSource, type QueryRunner } from 'typeorm';
import type { DatabasePolicy } from 'src/infrastructure/config/database.config';
import type { RuntimeConfig } from 'src/infrastructure/config/runtime.config';

export function fixturePolicy(
    input: NodeJS.ProcessEnv,
    purpose: DatabasePolicy['purpose'],
    transport: 'plaintext' | 'tls' = 'plaintext',
): DatabasePolicy {
    const {
        DB_FIXTURE_RUN_ID: runId,
        DB_FIXTURE_PUBLISHED_PORT: publishedPort,
    } = input;
    if (
        input.APP_ENV !== 'test' ||
        input.NODE_ENV !== 'test' ||
        input.DB_FIXTURE_ENABLE_LIVE !== '1' ||
        input.DATABASE_SSL !== (transport === 'tls' ? 'true' : 'false') ||
        !runId ||
        !/^[a-f0-9]{24}$/.test(runId) ||
        !publishedPort ||
        !/^[1-9][0-9]{0,4}$/.test(publishedPort) ||
        Number(publishedPort) === 5432 ||
        Number(publishedPort) > 65535 ||
        [
            'DB_FIXTURE_ADMIN_PASSWORD',
            'DB_FIXTURE_RUNTIME_PASSWORD',
            'DB_FIXTURE_MIGRATION_PASSWORD',
            'DB_FIXTURE_TLS_DIRECTORY',
        ].some((key) => input[key] !== undefined)
    ) {
        throw new Error('Expected isolated PostgreSQL fixture bindings.');
    }
    return {
        environment: 'test',
        purpose,
        host: transport === 'tls' ? 'localhost' : '127.0.0.1',
        port: Number(publishedPort),
        database: `doshka_fixture_${runId}`,
        username: `fixture_${purpose}`,
        tls: transport === 'tls',
    };
}

export async function assertFixtureSession(
    runner: Pick<QueryRunner, 'query'>,
    target: DatabasePolicy,
) {
    const [result] = (await runner.query(
        `SELECT current_database() = $1
            AND current_setting('cluster_name') = $1
            AND current_setting('server_version_num')::integer / 10000 = 16
            AND session_user::text = $2
            AND current_user = session_user
            AND pg_catalog.shobj_description(oid, 'pg_database') = $3 AS matches
         FROM pg_catalog.pg_database WHERE datname = current_database()`,
        [
            target.database,
            target.username,
            'Doshka disposable PostgreSQL role fixture',
        ],
    )) as { matches: boolean }[];
    if (result?.matches !== true) {
        throw new Error(
            'PostgreSQL session does not match the disposable PostgreSQL fixture.',
        );
    }
}

export async function checkFixtureBeforeStartup(
    options: RuntimeConfig['database'],
    target: DatabasePolicy,
) {
    const probe = await new DataSource({
        ...options,
        installExtensions: false,
        migrationsRun: false,
        connectTimeoutMS: 3000,
    }).initialize();
    const runner = probe.createQueryRunner();
    try {
        await assertFixtureSession(runner, target);
    } finally {
        await runner.release();
        await probe.destroy();
    }
}
