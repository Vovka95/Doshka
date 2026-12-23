const mockDataSource = jest.fn();
jest.mock('typeorm', () => ({ DataSource: mockDataSource }));

const input = {
    APP_ENV: 'local',
    NODE_ENV: 'development',
    DATABASE_SSL: 'false',
    MIGRATION_DATABASE_URL:
        'postgres://doshka_migration:synthetic@database:5432/doshka_local',
};

function load(bindings: NodeJS.ProcessEnv) {
    const env = jest.replaceProperty(process, 'env', bindings);
    try {
        jest.isolateModules(() => {
            jest.requireActual('./typeorm-data-source');
        });
    } finally {
        env.restore();
    }
}

test('CLI rejects Runtime credentials, incomplete inputs and unsafe transport before DataSource construction', () => {
    for (const invalid of [
        { ...input, DATABASE_URL: 'private-canary' },
        { ...input, MIGRATION_DATABASE_URL: undefined },
        { ...input, DATABASE_SSL: 'true' },
        { ...input, DATABASE_SYNCHRONIZE: 'true' },
        {
            ...input,
            MIGRATION_DATABASE_URL:
                input.MIGRATION_DATABASE_URL + '?channel_binding=require',
        },
    ])
        expect(() => load(invalid)).toThrow(/DATABASE|channel binding/);
    expect(mockDataSource).not.toHaveBeenCalled();
});

test.each(['1', 'false', '0', '', 'private-canary'])(
    'CLI rejects native driver override %j before DataSource construction',
    (value) => {
        expect(() => load({ ...input, NODE_PG_FORCE_NATIVE: value })).toThrow(
            /^MIGRATION_DATABASE_URL — database environment overrides forbidden$/,
        );
        expect(mockDataSource).not.toHaveBeenCalled();
    },
);

test('CLI keeps compiled discovery with the validated Migration role only', () => {
    load(input);
    expect(mockDataSource).toHaveBeenCalledWith({
        type: 'postgres',
        host: 'database',
        port: 5432,
        database: 'doshka_local',
        username: 'doshka_migration',
        password: 'synthetic',
        ssl: false,
        synchronize: false,
        installExtensions: false,
        migrationsRun: false,
        entities: ['dist/**/*.entity.js'],
        migrations: ['dist/migrations/*.js'],
    });
});
