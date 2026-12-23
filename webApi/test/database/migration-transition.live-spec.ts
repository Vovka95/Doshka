import { DataSource } from 'typeorm';
import { migrationConfig } from 'src/infrastructure/config/migration.config';
import { InitSchema1772654285985 } from 'src/migrations/1772654285985-InitSchema';
import { assertFixtureSession, fixturePolicy } from './live-target';

test('Migration can read history and alter an application table after transition', async () => {
    const target = fixturePolicy(process.env, 'migration');
    const { database } = migrationConfig(process.env, target);
    const source = await new DataSource({
        ...database,
        installExtensions: false,
        migrationsRun: false,
        connectTimeoutMS: 3000,
    }).initialize();
    const runner = source.createQueryRunner();
    try {
        await assertFixtureSession(runner, target);
        const history: unknown = await runner.query(
            'SELECT name FROM public.migrations ORDER BY id',
        );
        expect(history).toEqual([{ name: InitSchema1772654285985.name }]);

        await runner.startTransaction();
        try {
            await runner.query(
                'ALTER TABLE public.user_token ADD COLUMN fixture_transition_probe boolean',
            );
        } finally {
            await runner.rollbackTransaction();
        }
    } finally {
        await runner.release();
        await source.destroy();
    }
});
