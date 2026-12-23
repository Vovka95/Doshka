import { migrationConfig } from './migration.config';

const local = {
    APP_ENV: 'local',
    NODE_ENV: 'development',
    DATABASE_SSL: 'false',
    MIGRATION_DATABASE_URL:
        'postgres://doshka_migration:synthetic@database:5432/doshka_local',
};
test('Migration needs only explicit identity, transport and its own target', () => {
    const config = migrationConfig(local);
    expect(config.database).toMatchObject({
        username: 'doshka_migration',
        synchronize: false,
        ssl: false,
    });
    expect(Object.isFrozen(config)).toBe(true);
    for (const key of Object.keys(local))
        expect(() => migrationConfig({ ...local, [key]: undefined })).toThrow(
            key,
        );
});
test.each([
    'DATABASE_URL',
    'JWT_SECRET',
    'JWT_REFRESH_SECRET',
    'RESEND_API_KEY',
    'RESEND_BASE_URL',
    'RESEND_USER_AGENT',
    'MAIL_MODE',
    'EMAIL_FROM',
    'FRONTEND_ORIGIN',
    'FRONTEND_ORIGIN_WWW',
])('Migration rejects Runtime input %s', (key) => {
    expect(() => migrationConfig({ ...local, [key]: 'forbidden' })).toThrow(
        key,
    );
});
test.each(['test', 'production'] as const)(
    '%s Migration needs independent purpose-specific policy',
    (environment) => {
        const input = {
            APP_ENV: environment,
            NODE_ENV: environment,
            DATABASE_SSL: 'true',
            MIGRATION_DATABASE_URL:
                'postgresql://ddl:synthetic@db.run.invalid:5432/isolated',
        };
        const policy = {
            environment,
            purpose: 'migration',
            host: 'db.run.invalid',
            port: 5432,
            database: 'isolated',
            username: 'ddl',
            tls: true,
        } as const;
        expect(() => migrationConfig(input)).toThrow('policy');
        expect(() =>
            migrationConfig(input, { ...policy, purpose: 'runtime' }),
        ).toThrow('policy');
        expect(migrationConfig(input, policy).database.ssl).toEqual({
            rejectUnauthorized: true,
        });
    },
);
