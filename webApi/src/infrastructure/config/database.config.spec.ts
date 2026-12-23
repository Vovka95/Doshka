import { ConfigurationError, configurationDiagnostic } from './config-error';
import { databaseConfig, type DatabasePolicy } from './database.config';

const local = {
    APP_ENV: 'local',
    NODE_ENV: 'development',
    DATABASE_SSL: 'false',
};
const runtimeUrl =
    'postgres://doshka_runtime:synthetic@database:5432/doshka_local';
const migrationUrl = runtimeUrl.replace('doshka_runtime', 'doshka_migration');
const runtime = { ...local, DATABASE_URL: runtimeUrl };
const migration = { ...local, MIGRATION_DATABASE_URL: migrationUrl };
const policy: DatabasePolicy = {
    environment: 'test',
    purpose: 'runtime',
    host: 'db.run.invalid',
    port: 5432,
    database: 'run_1',
    username: 'run_reader',
    tls: true,
};
const isolated = {
    APP_ENV: 'test',
    NODE_ENV: 'test',
    DATABASE_SSL: 'true',
    DATABASE_URL:
        'postgresql://run_reader:p%40ss%3Aword@db.run.invalid:5432/run_1',
};

test('Local targets use fixed roles and explicit transport without synchronization', () => {
    const options = databaseConfig(runtime, 'runtime');
    expect(options).toEqual({
        type: 'postgres',
        host: 'database',
        port: 5432,
        username: 'doshka_runtime',
        database: 'doshka_local',
        password: 'synthetic',
        ssl: false,
        synchronize: false,
    });
    expect(Object.isFrozen(options)).toBe(true);
    expect(
        databaseConfig(
            { ...migration, DATABASE_SYNCHRONIZE: 'false' },
            'migration',
        ),
    ).toEqual({ ...options, username: 'doshka_migration' });
    expect(() =>
        databaseConfig(
            { ...local, DATABASE_URL: isolated.DATABASE_URL },
            'runtime',
            policy,
        ),
    ).toThrow('DATABASE_URL');
});

test('credentials cannot be borrowed, interchanged or supplied together', () => {
    const both = { ...runtime, ...migration };
    for (const input of [local, migration, both]) {
        expect(() => databaseConfig(input, 'runtime')).toThrow(
            ConfigurationError,
        );
    }
    for (const input of [local, runtime, both]) {
        expect(() => databaseConfig(input, 'migration')).toThrow(
            ConfigurationError,
        );
    }
    expect(() =>
        databaseConfig({ ...local, DATABASE_URL: migrationUrl }, 'runtime'),
    ).toThrow('DATABASE_URL');
    expect(() =>
        databaseConfig(
            { ...local, MIGRATION_DATABASE_URL: runtimeUrl },
            'migration',
        ),
    ).toThrow('MIGRATION_DATABASE_URL');
});

test.each([
    ['postgres:', 'https:'],
    ['database:', 'localhost:'],
    ['database:', 'database.invalid:'],
    [':5432', ''],
    [':5432', ':15432'],
    ['doshka_local', 'postgres'],
    ['doshka_runtime', 'postgres'],
    ['synthetic', ''],
    ['synthetic', '%20'],
    ['synthetic', '%ZZ'],
    ['synthetic', '%00'],
    ['doshka_local', 'x/../doshka_local'],
    ['doshka_local', 'doshka_local#fragment'],
])('rejects invalid connection component %s → %s', (from, to) => {
    expect(() =>
        databaseConfig(
            { ...runtime, DATABASE_URL: runtimeUrl.replace(from, to) },
            'runtime',
        ),
    ).toThrow('DATABASE_URL');
});

test.each([
    'PGHOST',
    'PGPORT',
    'PGUSER',
    'PGDATABASE',
    'PGPASSWORD',
    'PGPASSFILE',
    'PGSSLMODE',
    'PGOPTIONS',
    'PGSERVICE',
    'PGAPPNAME',
    'PGCONNECT_TIMEOUT',
    'PGSTATEMENT_TIMEOUT',
])('rejects inherited %s', (key) => {
    expect(() =>
        databaseConfig({ ...runtime, [key]: 'synthetic' }, 'runtime'),
    ).toThrow(ConfigurationError);
    expect(() =>
        databaseConfig({ ...migration, [key]: 'synthetic' }, 'migration'),
    ).toThrow(ConfigurationError);
});

test.each([
    { DATABASE_SSL: 'true' },
    { DATABASE_SSL: undefined },
    { DATABASE_SSL: '0' },
    { DATABASE_SYNCHRONIZE: 'true' },
    { DATABASE_SYNCHRONIZE: 'False' },
    { NODE_TLS_REJECT_UNAUTHORIZED: '0' },
])('rejects invalid transport or synchronization %j', (override) => {
    expect(() =>
        databaseConfig({ ...runtime, ...override }, 'runtime'),
    ).toThrow(ConfigurationError);
});

test('requires independent matching environment, purpose and target metadata', () => {
    const check = (trusted?: DatabasePolicy) =>
        databaseConfig(isolated, 'runtime', trusted);
    expect(() => check()).toThrow('policy');
    for (const mismatch of [
        { environment: 'production' },
        { purpose: 'migration' },
        { username: 'other' },
        { database: 'other' },
        { host: 'other.invalid' },
        { port: 5433 },
        { tls: false },
    ] as const)
        expect(() => check({ ...policy, ...mismatch })).toThrow(
            ConfigurationError,
        );
    expect(check(policy)).toMatchObject({
        password: 'p@ss:word',
        ssl: { rejectUnauthorized: true },
    });
    expect(() =>
        databaseConfig(
            { ...isolated, DATABASE_URL: runtimeUrl, DATABASE_SSL: 'false' },
            'runtime',
            {
                ...policy,
                host: 'database',
                username: 'doshka_runtime',
                database: 'doshka_local',
                tls: false,
            },
        ),
    ).toThrow('DATABASE_URL');
});

test('Production requires verified TLS for both connection purposes', () => {
    const prod = { ...isolated, APP_ENV: 'production', NODE_ENV: 'production' };
    const trusted: DatabasePolicy = { ...policy, environment: 'production' };
    expect(databaseConfig(prod, 'runtime', trusted).ssl).toEqual({
        rejectUnauthorized: true,
    });
    expect(() =>
        databaseConfig({ ...prod, DATABASE_SSL: 'false' }, 'runtime', {
            ...trusted,
            tls: false,
        }),
    ).toThrow('DATABASE_SSL');
    const settings = {
        APP_ENV: 'production',
        NODE_ENV: 'production',
        DATABASE_SSL: 'true',
        MIGRATION_DATABASE_URL: prod.DATABASE_URL.replace(
            'run_reader',
            'ddl_owner',
        ),
    };
    const target: DatabasePolicy = {
        ...trusted,
        purpose: 'migration',
        username: 'ddl_owner',
    };
    expect(databaseConfig(settings, 'migration', target).ssl).toEqual({
        rejectUnauthorized: true,
    });
    expect(() =>
        databaseConfig({ ...settings, DATABASE_SSL: 'false' }, 'migration', {
            ...target,
            tls: false,
        }),
    ).toThrow('DATABASE_SSL');
});

test('only explicitly approved sslmode=require becomes structured verified TLS', () => {
    const input = {
        ...isolated,
        DATABASE_URL: isolated.DATABASE_URL + '?sslmode=require',
    };
    expect(() => databaseConfig(input, 'runtime', policy)).toThrow(
        'DATABASE_URL',
    );
    const options = databaseConfig(input, 'runtime', {
        ...policy,
        allowRequireMode: true,
    });
    expect(options.ssl).toEqual({ rejectUnauthorized: true });
    expect(Object.isFrozen(options.ssl)).toBe(true);
    for (const key of ['url', 'connectionString', 'extra'])
        expect(options).not.toHaveProperty(key);
    expect(() =>
        databaseConfig(
            { ...runtime, DATABASE_URL: runtimeUrl + '?sslmode=require' },
            'runtime',
        ),
    ).toThrow('DATABASE_URL');
});

test.each([
    '',
    'sslmode=disable',
    'sslmode=no-verify',
    'sslmode=require&sslmode=require',
    'sslmode=require&sslmode=disable',
    'uselibpqcompat=true',
    'sslrootcert=file',
    'unknown=value',
])('rejects unsupported parameters %s', (query) => {
    expect(() =>
        databaseConfig(
            { ...isolated, DATABASE_URL: isolated.DATABASE_URL + '?' + query },
            'runtime',
            { ...policy, allowRequireMode: true },
        ),
    ).toThrow('DATABASE_URL');
});

test('mandatory channel binding is never silently downgraded', () => {
    const url =
        isolated.DATABASE_URL + '?sslmode=require&channel_binding=require';
    expect(() =>
        databaseConfig({ ...isolated, DATABASE_URL: url }, 'runtime', {
            ...policy,
            allowRequireMode: true,
        }),
    ).toThrow('channel binding');
    expect(() =>
        databaseConfig(
            { ...migration, MIGRATION_DATABASE_URL: url },
            'migration',
        ),
    ).toThrow('channel binding');
});

test('diagnostics exclude credentials, query values and URL parser details', () => {
    for (const url of [
        'synthetic-canary',
        runtimeUrl.replace('synthetic', 'synthetic-canary%AA'),
        runtimeUrl + '?x=synthetic-canary',
    ]) {
        try {
            databaseConfig({ ...runtime, DATABASE_URL: url }, 'runtime');
            throw new Error('expected rejection');
        } catch (error: unknown) {
            expect(error).toBeInstanceOf(ConfigurationError);
            expect(configurationDiagnostic(error)).toContain('DATABASE_URL');
            expect(String(error)).not.toContain('synthetic-canary');
        }
    }
});

test('TLS requires a named endpoint for hostname verification', () => {
    expect(() =>
        databaseConfig(
            {
                ...isolated,
                DATABASE_URL: isolated.DATABASE_URL.replace(
                    policy.host,
                    '127.0.0.1',
                ),
            },
            'runtime',
            { ...policy, host: '127.0.0.1' },
        ),
    ).toThrow('DATABASE_URL');
});

test('an isolated non-TLS policy cannot approve sslmode=require', () => {
    const target = { ...policy, tls: false, allowRequireMode: true };
    const settings = { ...isolated, DATABASE_SSL: 'false' };
    expect(databaseConfig(settings, 'runtime', target).ssl).toBe(false);
    expect(() =>
        databaseConfig(
            {
                ...settings,
                DATABASE_URL: settings.DATABASE_URL + '?sslmode=require',
            },
            'runtime',
            target,
        ),
    ).toThrow('DATABASE_URL');
});
