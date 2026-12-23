import { databaseConfig } from 'src/infrastructure/config/database.config';
import { assertFixtureSession, fixturePolicy } from './live-target';

const input = {
    APP_ENV: 'test',
    NODE_ENV: 'test',
    DB_FIXTURE_RUN_ID: 'a'.repeat(24),
    DB_FIXTURE_PUBLISHED_PORT: '49152',
    DB_FIXTURE_ENABLE_LIVE: '1',
    DATABASE_SSL: 'false',
};

test.each([
    { APP_ENV: 'local' },
    { NODE_ENV: 'production' },
    { DB_FIXTURE_ENABLE_LIVE: undefined },
    { DB_FIXTURE_PUBLISHED_PORT: '5432' },
    { DB_FIXTURE_PUBLISHED_PORT: '65536' },
    { DB_FIXTURE_RUN_ID: 'local' },
    { DATABASE_SSL: 'true' },
    { DB_FIXTURE_MIGRATION_PASSWORD: 'synthetic' },
])('rejects unsafe fixture metadata %j', (override) => {
    expect(() => fixturePolicy({ ...input, ...override }, 'runtime')).toThrow(
        'Expected isolated PostgreSQL fixture bindings',
    );
});

test('the existing validator matches the candidate URL against fixture metadata', () => {
    const policy = fixturePolicy(input, 'runtime');
    const url = `postgres://fixture_runtime:synthetic@127.0.0.1:49152/${policy.database}`;
    expect(
        databaseConfig({ ...input, DATABASE_URL: url }, 'runtime', policy),
    ).toMatchObject({
        host: '127.0.0.1',
        port: 49152,
        database: policy.database,
        username: 'fixture_runtime',
    });
    for (const candidate of [
        url.replace('127.0.0.1', 'db.example.invalid'),
        url.replace('49152', '49153'),
        url.replace(policy.database, 'doshka_local'),
        url.replace('fixture_runtime', 'fixture_migration'),
    ]) {
        expect(() =>
            databaseConfig(
                { ...input, DATABASE_URL: candidate },
                'runtime',
                policy,
            ),
        ).toThrow('unapproved database target');
    }
});

test('a live session must confirm the fixture marker and expected role', async () => {
    const policy = fixturePolicy(input, 'migration');
    const query = jest.fn().mockResolvedValue([{ matches: false }]);
    await expect(assertFixtureSession({ query }, policy)).rejects.toThrow(
        'PostgreSQL session does not match',
    );
    expect(query).toHaveBeenCalledWith(expect.any(String), [
        policy.database,
        'fixture_migration',
        'Doshka disposable PostgreSQL role fixture',
    ]);
    query.mockResolvedValueOnce([{ matches: true }]);
    await expect(
        assertFixtureSession({ query }, policy),
    ).resolves.toBeUndefined();
});
