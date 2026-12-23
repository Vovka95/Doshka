import { DataSource, MigrationExecutor } from 'typeorm';
import { migrationConfig } from 'src/infrastructure/config/migration.config';
import { InitSchema1772654285985 } from 'src/migrations/1772654285985-InitSchema';
import { assertFixtureSession, fixturePolicy } from './live-target';

test('Migration applies the reviewed initial schema in the dedicated fixture', async () => {
    const target = fixturePolicy(process.env, 'migration');
    const { database } = migrationConfig(process.env, target);
    const source = await new DataSource({
        ...database,
        installExtensions: false,
        migrationsRun: false,
        connectTimeoutMS: 3000,
        migrations: [InitSchema1772654285985],
    }).initialize();
    const runner = source.createQueryRunner();
    try {
        await assertFixtureSession(runner, target);
        const [{ empty }] = (await runner.query(
            `SELECT to_regclass('public."user"') IS NULL
                AND to_regclass('public.user_token') IS NULL
                AND to_regclass('public.auth_session') IS NULL
                AND to_regclass('public.migrations') IS NULL AS empty`,
        )) as { empty: boolean }[];
        expect(empty).toBe(true);
        const migrations = new MigrationExecutor(source, runner);
        migrations.transaction = 'all';
        const applied = await migrations.executePendingMigrations();
        expect(applied.map(({ name }) => name)).toEqual([
            'InitSchema1772654285985',
        ]);
        const [{ ownsTables }] = (await runner.query(
            `SELECT count(*) = 4 AS "ownsTables"
             FROM pg_catalog.pg_tables
             WHERE schemaname = 'public'
                AND tablename IN ('user', 'user_token', 'auth_session', 'migrations')
                AND tableowner = current_user`,
        )) as { ownsTables: boolean }[];
        expect(ownsTables).toBe(true);
    } finally {
        await runner.release();
        await source.destroy();
    }
});
