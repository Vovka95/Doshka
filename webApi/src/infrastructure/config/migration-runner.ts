import 'reflect-metadata';
import { resolve } from 'node:path';
import {
    AbstractLogger,
    DataSource,
    MigrationExecutor,
    type QueryRunner,
} from 'typeorm';
import type { EnvironmentInputs } from './config.types';
import type { DatabasePolicy } from './database.config';
import { migrationConfig } from './migration.config';
import {
    type LocalMigrationScope,
    verifyLocalMigrationScope,
} from './local-migration-scope';

// TypeORM logs migration errors even when logging is disabled.
class MigrationLogger extends AbstractLogger {
    protected writeLog(): void {
        // The command reports only approved diagnostics.
    }
}

export class MigrationOperationError extends Error {}

type MigrationTarget = Readonly<{
    database: string;
    username: string;
}>;

type VerifySession = (
    runner: Pick<QueryRunner, 'query'>,
    target: MigrationTarget,
) => Promise<void>;

async function verifyMigrationSession(
    runner: QueryRunner,
    target: MigrationTarget,
) {
    const [result] = (await runner.query(
        `SELECT current_database() = $1
            AND session_user::text = $2
            AND current_user = session_user
            AND current_schema() = 'public'
            AND has_schema_privilege(current_user, 'public', 'USAGE')
            AND has_schema_privilege(current_user, 'public', 'CREATE')
            AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
            AND NOT EXISTS (
                SELECT FROM pg_catalog.pg_auth_members WHERE member = roles.oid
            )
            AND NOT EXISTS (
                SELECT FROM pg_catalog.pg_database
                WHERE datname = current_database() AND datdba = roles.oid
            ) AS matches
         FROM pg_catalog.pg_roles AS roles WHERE rolname = current_user`,
        [target.database, target.username],
    )) as { matches: boolean }[];
    if (result?.matches !== true) {
        throw new MigrationOperationError(
            'Migration session did not match the approved database, role or schema',
        );
    }
}

export async function applyMigrations(
    input: EnvironmentInputs,
    isolatedTest?: {
        policy: DatabasePolicy;
        verifySession: VerifySession;
    },
    localScope?: LocalMigrationScope,
): Promise<number> {
    if (
        input.APP_ENV === 'production' ||
        (isolatedTest && input.APP_ENV !== 'test') ||
        (localScope && input.APP_ENV !== 'local')
    ) {
        throw new MigrationOperationError(
            'Migration environment is not enabled',
        );
    }
    const { database } = migrationConfig(input, isolatedTest?.policy);
    const source = await new DataSource({
        ...database,
        schema: 'public',
        installExtensions: false,
        migrationsRun: false,
        connectTimeoutMS: 5000,
        logger: new MigrationLogger(),
        migrations: [resolve(__dirname, '../../migrations/*.js')],
    }).initialize();

    try {
        if (source.migrations.length === 0) {
            throw new MigrationOperationError(
                'Compiled artifact contains no migrations',
            );
        }
        const runner = source.createQueryRunner();
        try {
            // Set the path before calling unqualified functions or executing DDL.
            await runner.startTransaction();
            try {
                await runner.query('SET LOCAL search_path TO public, pg_temp');
                await runner.query("SET LOCAL lock_timeout TO '5s'");
                await verifyMigrationSession(runner, database);
                await isolatedTest?.verifySession(runner, {
                    database: database.database,
                    username: database.username,
                });

                // A transaction-scoped lock serializes cooperating runners for this schema.
                const [result] = (await runner.query(
                    'SELECT pg_try_advisory_xact_lock($1, $2) AS locked',
                    [0x444f5348, 1],
                )) as { locked: boolean }[];
                if (result?.locked !== true) {
                    throw new MigrationOperationError(
                        'Another migration operation holds the database lock',
                    );
                }
                if (localScope) {
                    await verifyLocalMigrationScope(
                        runner,
                        localScope,
                        source.migrations
                            .map(
                                (migration) =>
                                    migration.name ??
                                    migration.constructor.name,
                            )
                            .sort((left, right) =>
                                left.slice(-13).localeCompare(right.slice(-13)),
                            ),
                    ).catch(() => {
                        throw new MigrationOperationError(
                            'Approved Local migration scope changed. Verify the artifact, target, and history.',
                        );
                    });
                }

                // TypeORM initializes its history table before starting its own transaction.
                const executor = new MigrationExecutor(source, runner);
                executor.transaction = 'all';
                const applied = await executor.executePendingMigrations();
                if (
                    localScope &&
                    JSON.stringify(applied.map(({ name }) => name)) !==
                        JSON.stringify(localScope.pending)
                ) {
                    throw new MigrationOperationError(
                        'Applied migrations did not match the approved Local batch',
                    );
                }
                await runner.commitTransaction();
                return applied.length;
            } catch (error) {
                if (runner.isTransactionActive)
                    await runner.rollbackTransaction();
                throw error;
            }
        } finally {
            await runner.release();
        }
    } finally {
        await source.destroy();
    }
}
