import { databaseConfig } from 'src/infrastructure/config/database.config';
import { typeormConfig } from 'src/infrastructure/config/typeorm.config';
import { fixtureMigrationSource } from './fixture-migration-source';
import { fixtureTransport } from './fixture-transport';

const input = {
    APP_ENV: 'test',
    NODE_ENV: 'test',
    DATABASE_SSL: 'true',
    DB_FIXTURE_RUN_ID: 'a'.repeat(24),
    DB_FIXTURE_PUBLISHED_PORT: '49152',
    DB_FIXTURE_ENABLE_LIVE: '1',
    DB_FIXTURE_TRANSPORT_CASE: 'trusted',
};

test.each(['runtime', 'migration'] as const)(
    '%s uses the approved named host and verified TLS options',
    (purpose) => {
        const { target } = fixtureTransport(input, purpose);
        const url = `postgres://${target.username}:synthetic@localhost:49152/${target.database}`;
        const expected = {
            host: 'localhost',
            ssl: { rejectUnauthorized: true },
            installExtensions: false,
            migrationsRun: false,
            synchronize: false,
        };
        if (purpose === 'runtime') {
            const validated = databaseConfig(
                { ...input, DATABASE_URL: url },
                purpose,
                target,
            );
            expect(typeormConfig(validated)).toMatchObject(expected);
        } else {
            const env = jest.replaceProperty(process, 'env', {
                ...input,
                MIGRATION_DATABASE_URL: url,
            });
            try {
                const source = fixtureMigrationSource(target);
                expect(source.options).toMatchObject(expected);
                expect(source.isInitialized).toBe(false);
            } finally {
                env.restore();
            }
        }
    },
);

test.each(['runtime', 'migration'] as const)(
    '%s refuses plaintext under a TLS fixture policy',
    (purpose) => {
        expect(() =>
            fixtureTransport({ ...input, DATABASE_SSL: 'false' }, purpose),
        ).toThrow('Expected isolated PostgreSQL fixture bindings');
        expect(
            fixtureTransport(
                {
                    ...input,
                    DATABASE_SSL: 'false',
                    DB_FIXTURE_TRANSPORT_CASE: 'plaintext',
                },
                purpose,
            ).target,
        ).toMatchObject({ host: '127.0.0.1', tls: false });
    },
);

test('transport probes require a known case', () => {
    expect(() =>
        fixtureTransport(
            { ...input, DB_FIXTURE_TRANSPORT_CASE: 'other' },
            'runtime',
        ),
    ).toThrow('Select a PostgreSQL fixture transport case');
});
