import { Test } from '@nestjs/testing';
import { Resend } from 'resend';
import { EmailModule } from '../email/email.module';
import {
    ApplicationConfigModule,
    AUTH_CONFIG,
    DATABASE_CONFIG,
} from './application-config.module';
import { type RuntimePolicy, type RuntimeConfig } from './runtime.config';
import { startApplication, startRuntime } from './startup';
import { typeormConfig } from './typeorm.config';
import { configurationDiagnostic } from './config-error';

jest.mock('resend', () => ({ Resend: jest.fn() }));

const local = {
    APP_ENV: 'local',
    NODE_ENV: 'development',
    PORT: '4000',
    FRONTEND_ORIGIN: 'http://localhost:5173',
    DATABASE_URL:
        'postgres://doshka_runtime:synthetic@database:5432/doshka_local',
    DATABASE_SSL: 'false',
    JWT_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'b'.repeat(32),
    JWT_EXPIRES_IN: '15m',
    JWT_REFRESH_EXPIRES_IN: '24h',
    COOKIE_SECURE: 'false',
    MAIL_MODE: 'capture',
    EMAIL_FROM: 'mail@example.invalid',
};
const input = {
    ...local,
    APP_ENV: 'production',
    NODE_ENV: 'production',
    PORT: '8000',
    DATABASE_URL:
        'postgresql://reader:synthetic@db.example.invalid:5432/isolated',
    DATABASE_SSL: 'true',
    FRONTEND_ORIGIN: 'https://app.example.invalid',
    COOKIE_SECURE: 'true',
    MAIL_MODE: 'resend',
    RESEND_API_KEY: 'synthetic-key',
};
const policy: RuntimePolicy = {
    database: {
        environment: 'production',
        purpose: 'runtime',
        host: 'db.example.invalid',
        port: 5432,
        database: 'isolated',
        username: 'reader',
        tls: true,
    },
    origin: {
        environment: 'production',
        frontend: 'https://app.example.invalid',
        secure: true,
    },
};

test('invalid inputs never reach the application import and initialization callback', async () => {
    const initialize = jest.fn().mockResolvedValue(undefined);
    const read = jest.fn(() => '');
    await expect(
        startRuntime(
            { ...local, MAIL_MODE: 'resend' },
            initialize,
            undefined,
            read,
        ),
    ).rejects.toThrow('MAIL_MODE');
    await expect(startRuntime(input, initialize)).rejects.toThrow('policy');
    for (const [key, value] of [
        ['MIGRATION_DATABASE_URL', 'forbidden'],
        ['JWT_EXPIRES_IN', 'private-canary'],
        ['DATABASE_SSL', 'false'],
        ['COOKIE_SECURE', 'false'],
        ['RESEND_API_KEY', ''],
        ['FRONTEND_ORIGIN', 'https://unapproved.invalid'],
        ['PORT', '0'],
    ]) {
        await expect(
            startRuntime({ ...input, [key]: value }, initialize, policy, read),
        ).rejects.toThrow(key);
    }
    const isolated = {
        ...input,
        APP_ENV: 'test',
        NODE_ENV: 'test',
        MAIL_MODE: 'fake',
        RESEND_API_KEY: undefined,
    };
    await expect(
        startRuntime(
            { ...isolated, RESEND_API_KEY: '' },
            initialize,
            {
                database: { ...policy.database, environment: 'test' },
                origin: {
                    ...policy.origin,
                    environment: 'test',
                    reservedProductionDomain: 'release.invalid',
                },
            },
            read,
        ),
    ).rejects.toThrow('RESEND_API_KEY');
    expect(read).toHaveBeenCalledTimes(1);
    expect(initialize).not.toHaveBeenCalled();
    expect(Resend).not.toHaveBeenCalled();
});

test.each(['1', 'false', '0', '', 'private-canary'])(
    'rejects native driver override %j before Runtime initialization',
    async (value) => {
        const initialize = jest.fn();
        const startup = startRuntime(
            { ...input, NODE_PG_FORCE_NATIVE: value },
            initialize,
            policy,
        );
        await expect(startup.catch(configurationDiagnostic)).resolves.toBe(
            'DATABASE_URL — database environment overrides forbidden',
        );
        expect(initialize).not.toHaveBeenCalled();
    },
);

test('sanitized file failure precedes initialization', async () => {
    const initialize = jest.fn();
    const failure = startRuntime(local, initialize, undefined, () => {
        throw new Error('private-canary');
    });
    await expect(failure.catch(configurationDiagnostic)).resolves.toBe(
        'APP_ENV — cannot load Local configuration',
    );
    expect(initialize).not.toHaveBeenCalled();
});

test('validated snapshot supplies only structured database options and authorized mail', async () => {
    const initialize = jest.fn(async (config: RuntimeConfig) => {
        expect(config.port).toBe(8000);
        expect(config.frontend).toBe(input.FRONTEND_ORIGIN);
        const module = await Test.createTestingModule({
            imports: [ApplicationConfigModule.register(config), EmailModule],
        }).compile();
        try {
            expect(module.get<RuntimeConfig['auth']>(AUTH_CONFIG)).toBe(
                config.auth,
            );
            const options = typeormConfig(
                module.get<RuntimeConfig['database']>(DATABASE_CONFIG),
            );
            expect(options).toEqual({
                ...config.database,
                installExtensions: false,
                migrationsRun: false,
                autoLoadEntities: true,
            });
            expect(options).toMatchObject({
                synchronize: false,
                ssl: { rejectUnauthorized: true },
                host: 'db.example.invalid',
            });
            expect(Resend).toHaveBeenCalledTimes(1);
            expect(Resend).toHaveBeenCalledWith('synthetic-key');
        } finally {
            await module.close();
        }
    });
    await startRuntime(input, initialize, policy);
    expect(initialize).toHaveBeenCalledTimes(1);
});

describe('application startup lifecycle', () => {
    function application() {
        return {
            listen: jest.fn().mockResolvedValue(undefined),
            close: jest.fn().mockResolvedValue(undefined),
        };
    }

    test('configures before listening and leaves a successful app open', async () => {
        const app = application();
        const configure = jest.fn(() => {
            expect(app.listen).not.toHaveBeenCalled();
        });
        await startApplication(app, 4000, configure);
        expect(configure).toHaveBeenCalledTimes(1);
        expect(app.listen).toHaveBeenCalledWith(4000);
        expect(app.close).not.toHaveBeenCalled();
    });

    test('closes once without listening when setup throws', async () => {
        const app = application();
        const error = new Error('setup failed');
        await expect(
            startApplication(app, 4000, () => {
                throw error;
            }),
        ).rejects.toBe(error);
        expect(app.listen).not.toHaveBeenCalled();
        expect(app.close).toHaveBeenCalledTimes(1);
    });

    test('waits for shutdown after a listener failure', async () => {
        const app = application();
        const error = new Error('address in use');
        app.listen.mockRejectedValue(error);
        const events: string[] = [];
        app.close.mockImplementation(async () => {
            await new Promise<void>((resolve) => setImmediate(resolve));
            events.push('closed');
        });
        const startup = startApplication(app, 4000, jest.fn()).catch(
            (reason: unknown) => {
                events.push('rejected');
                throw reason;
            },
        );
        await expect(startup).rejects.toBe(error);
        expect(app.close).toHaveBeenCalledTimes(1);
        expect(events).toEqual(['closed', 'rejected']);
    });

    test('cleanup failure preserves the original error and safe diagnostic', async () => {
        const app = application();
        const error = new Error('private-listener-canary');
        app.listen.mockRejectedValue(error);
        app.close.mockRejectedValue(new Error('private-close-canary'));
        const startup = startApplication(app, 4000, jest.fn());
        await expect(startup).rejects.toBe(error);
        await expect(startup.catch(configurationDiagnostic)).resolves.toBe(
            'Configuration initialization failed',
        );
        expect(app.close).toHaveBeenCalledTimes(1);
    });
});
