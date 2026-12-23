import { fixtureMigrationSource } from './fixture-migration-source';
import { fixtureTransport, verifyFixtureTransport } from './fixture-transport';

test('Migration obeys the disposable fixture transport policy', async () => {
    const scenario = fixtureTransport(process.env, 'migration');
    await verifyFixtureTransport(
        fixtureMigrationSource(scenario.target),
        scenario,
    );
});
