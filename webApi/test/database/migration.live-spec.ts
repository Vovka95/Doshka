import { resolve } from 'node:path';
import { DataSource } from 'typeorm';
import { migrationConfig } from 'src/infrastructure/config/migration.config';
import { assertFixtureSession, fixturePolicy } from './live-target';

test('the compiled Migration runner rejects an invalid session and applies the reviewed schema once', async () => {
    const target = fixturePolicy(process.env, 'migration');
    const { database } = migrationConfig(process.env, target);
    const { applyMigrations } = jest.requireActual<
        typeof import('src/infrastructure/config/migration-runner')
    >(
        resolve(
            __dirname,
            '../../dist/infrastructure/config/migration-runner.js',
        ),
    );
    const source = await new DataSource({
        ...database,
        installExtensions: false,
        migrationsRun: false,
        connectTimeoutMS: 3000,
    }).initialize();
    const runner = source.createQueryRunner();
    try {
        await assertFixtureSession(runner, target);
        const expectEmpty = async () => {
            const [{ empty }] = (await runner.query(
                `SELECT to_regclass('public."user"') IS NULL
                AND to_regclass('public.user_token') IS NULL
                AND to_regclass('public.auth_session') IS NULL
                AND to_regtype('public.user_token_type_enum') IS NULL
                AND to_regclass('public.typeorm_metadata') IS NULL
                AND to_regclass('public.migrations') IS NULL AS empty`,
            )) as { empty: boolean }[];
            expect(empty).toBe(true);
        };
        await expectEmpty();
        await expect(
            applyMigrations(process.env, {
                policy: target,
                verifySession: (session) =>
                    assertFixtureSession(session, {
                        ...target,
                        database: target.database + '_invalid',
                    }),
            }),
        ).rejects.toThrow('does not match the disposable PostgreSQL fixture');
        await expectEmpty();

        const operation = {
            policy: target,
            verifySession: (
                session: Parameters<typeof assertFixtureSession>[0],
            ) => assertFixtureSession(session, target),
        };
        await expect(applyMigrations(process.env, operation)).resolves.toBe(1);
        const history = (await runner.query(
            'SELECT id, timestamp, name FROM public.migrations ORDER BY id',
        )) as { id: number; timestamp: string; name: string }[];
        expect(history).toEqual([
            {
                id: expect.any(Number) as number,
                timestamp: '1772654285985',
                name: 'InitSchema1772654285985',
            },
        ]);
        await expect(applyMigrations(process.env, operation)).resolves.toBe(0);
        expect(
            await runner.query(
                'SELECT id, timestamp, name FROM public.migrations ORDER BY id',
            ),
        ).toEqual(history);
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
