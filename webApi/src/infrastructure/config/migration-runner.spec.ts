import { DataSource, MigrationExecutor } from 'typeorm';
import { InitSchema1772654285985 } from '../../migrations/1772654285985-InitSchema';
import { applyMigrations } from './migration-runner';
import * as localScopeModule from './local-migration-scope';

const input = {
    APP_ENV: 'local',
    NODE_ENV: 'development',
    DATABASE_SSL: 'false',
    MIGRATION_DATABASE_URL:
        'postgres://doshka_migration:synthetic@database:5432/doshka_local',
};

function mockConnection({
    matches = true,
    locked = true,
    migrations = [new InitSchema1772654285985()],
} = {}) {
    const events: string[] = [];
    const runner = {
        isTransactionActive: false,
        startTransaction: jest.fn(() => {
            events.push('begin');
            runner.isTransactionActive = true;
            return Promise.resolve();
        }),
        commitTransaction: jest.fn(() => {
            events.push('commit');
            runner.isTransactionActive = false;
            return Promise.resolve();
        }),
        rollbackTransaction: jest.fn(() => {
            events.push('rollback');
            runner.isTransactionActive = false;
            return Promise.resolve();
        }),
        release: jest.fn(() => {
            events.push('release');
            return Promise.resolve();
        }),
        query: jest.fn((sql: string) => {
            if (sql.includes('FROM pg_catalog.pg_roles')) {
                events.push('verify session');
                return Promise.resolve([{ matches }]);
            }
            if (sql.includes('pg_try_advisory_xact_lock')) {
                events.push('lock');
                return Promise.resolve([{ locked }]);
            }
            expect(sql).toMatch(/^SET LOCAL (search_path|lock_timeout)/);
            return Promise.resolve([]);
        }),
    };
    jest.spyOn(DataSource.prototype, 'initialize').mockImplementation(function (
        this: DataSource,
    ) {
        events.push('connect');
        this.migrations.push(...migrations);
        return Promise.resolve(this);
    });
    jest.spyOn(DataSource.prototype, 'createQueryRunner').mockReturnValue(
        runner as unknown as ReturnType<DataSource['createQueryRunner']>,
    );
    jest.spyOn(DataSource.prototype, 'destroy').mockImplementation(() => {
        events.push('disconnect');
        return Promise.resolve();
    });
    const execute = jest
        .spyOn(MigrationExecutor.prototype, 'executePendingMigrations')
        .mockImplementation(function (this: MigrationExecutor) {
            expect(this.queryRunner).toBe(runner);
            expect(this.transaction).toBe('all');
            expect(runner.isTransactionActive).toBe(true);
            events.push('execute');
            return Promise.resolve([]);
        });
    return { events, runner, execute };
}

afterEach(() => jest.restoreAllMocks());

test('rejects an empty migration artifact before any query or history write', async () => {
    const { events, runner, execute } = mockConnection({ migrations: [] });
    await expect(applyMigrations(input)).rejects.toThrow(
        'Compiled artifact contains no migrations',
    );
    expect(runner.query).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    expect(events).toEqual(['connect', 'disconnect']);
});

test.each([
    { ...input, DATABASE_URL: 'runtime-credential' },
    { ...input, DATABASE_SYNCHRONIZE: 'true' },
    {
        ...input,
        MIGRATION_DATABASE_URL: input.MIGRATION_DATABASE_URL.replace(
            'doshka_local',
            'wrong',
        ),
    },
    { ...input, APP_ENV: 'test', NODE_ENV: 'test' },
    { ...input, APP_ENV: 'production', NODE_ENV: 'production' },
])(
    'rejects unsafe or untrusted configuration before connecting',
    async (bindings) => {
        const initialize = jest
            .spyOn(DataSource.prototype, 'initialize')
            .mockRejectedValue(new Error('unexpected connection'));
        await expect(applyMigrations(bindings)).rejects.toThrow(
            /DATABASE|environment is not enabled/,
        );
        expect(initialize).not.toHaveBeenCalled();
    },
);

test('verifies the session and holds the lock before executing in the same transaction', async () => {
    const { events, runner } = mockConnection();
    await expect(applyMigrations(input)).resolves.toBe(0);
    expect(events).toEqual([
        'connect',
        'begin',
        'verify session',
        'lock',
        'execute',
        'commit',
        'release',
        'disconnect',
    ]);
    expect(runner.query).toHaveBeenCalledWith(
        expect.stringContaining('current_database() = $1'),
        ['doshka_local', 'doshka_migration'],
    );
});

test.each([
    [{ matches: false }, 'session did not match', ['verify session']],
    [{ locked: false }, 'holds the database lock', ['verify session', 'lock']],
] as const)(
    'stops before the executor when preflight fails',
    async (result, error, preflight) => {
        const { events, execute } = mockConnection(result);
        await expect(applyMigrations(input)).rejects.toThrow(error);
        expect(execute).not.toHaveBeenCalled();
        expect(events).toEqual([
            'connect',
            'begin',
            ...preflight,
            'rollback',
            'release',
            'disconnect',
        ]);
    },
);

test('verifies the independently selected Test session before taking the lock', async () => {
    const { events, runner, execute } = mockConnection();
    const verifySession = jest
        .fn()
        .mockRejectedValue(new Error('fixture mismatch'));
    const policy = {
        environment: 'test',
        purpose: 'migration',
        host: '127.0.0.1',
        port: 54321,
        database: 'fixture',
        username: 'fixture_migration',
        tls: false,
    } as const;
    await expect(
        applyMigrations(
            {
                ...input,
                APP_ENV: 'test',
                NODE_ENV: 'test',
                MIGRATION_DATABASE_URL:
                    'postgres://fixture_migration:synthetic@127.0.0.1:54321/fixture',
            },
            { policy, verifySession },
        ),
    ).rejects.toThrow('fixture mismatch');
    expect(verifySession).toHaveBeenCalledWith(runner, {
        database: 'fixture',
        username: 'fixture_migration',
    });
    expect(execute).not.toHaveBeenCalled();
    expect(events).toEqual([
        'connect',
        'begin',
        'verify session',
        'rollback',
        'release',
        'disconnect',
    ]);
});

test('rolls back migration and history changes on executor failure', async () => {
    const { events, execute } = mockConnection();
    execute.mockRejectedValue(new Error('migration failed'));
    await expect(applyMigrations(input)).rejects.toThrow('migration failed');
    expect(events).toEqual([
        'connect',
        'begin',
        'verify session',
        'lock',
        'rollback',
        'release',
        'disconnect',
    ]);
});

const approvedScope: localScopeModule.LocalMigrationScope = {
    image: `sha256:${'a'.repeat(64)}`,
    address: '172.20.0.2',
    started: '1772654285.123456',
    initial: true,
    manifest: [{ name: 'InitSchema1772654285985', sha256: 'b'.repeat(64) }],
    history: [],
    pending: ['InitSchema1772654285985'],
    hasHistory: false,
};

test('validates the approved scope under the existing lock before any history or migration execution', async () => {
    const { events, runner, execute } = mockConnection();
    const check = jest
        .spyOn(localScopeModule, 'verifyLocalMigrationScope')
        .mockImplementation(() => {
            events.push('scope');
            return Promise.reject(new Error('artifact changed'));
        });
    await expect(
        applyMigrations(input, undefined, approvedScope),
    ).rejects.toThrow('Approved Local migration scope changed');
    expect(check).toHaveBeenCalledWith(runner, approvedScope, [
        'InitSchema1772654285985',
    ]);
    expect(execute).not.toHaveBeenCalled();
    expect(events).toEqual([
        'connect',
        'begin',
        'verify session',
        'lock',
        'scope',
        'rollback',
        'release',
        'disconnect',
    ]);
});

test('checks the applied batch before committing the Local migration transaction', async () => {
    const { events, execute } = mockConnection();
    jest.spyOn(
        localScopeModule,
        'verifyLocalMigrationScope',
    ).mockResolvedValue();
    execute.mockResolvedValueOnce([
        {
            name: 'InitSchema1772654285985',
            timestamp: 1772654285985,
        } as Awaited<
            ReturnType<MigrationExecutor['executePendingMigrations']>
        >[number],
    ]);
    await expect(
        applyMigrations(input, undefined, approvedScope),
    ).resolves.toBe(1);
    expect(events).toContain('commit');
});

test('preserves the current Production rejection with or without a Local approval scope', async () => {
    const initialize = jest.spyOn(DataSource.prototype, 'initialize');
    const production = {
        ...input,
        APP_ENV: 'production',
        NODE_ENV: 'production',
    };
    await expect(applyMigrations(production)).rejects.toThrow(
        'environment is not enabled',
    );
    await expect(
        applyMigrations(production, undefined, approvedScope),
    ).rejects.toThrow('environment is not enabled');
    expect(initialize).not.toHaveBeenCalled();
});
