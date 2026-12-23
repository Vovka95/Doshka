import { Test } from '@nestjs/testing';
import { Resend } from 'resend';
import { EmailModule } from '../email/email.module';
import {
    ApplicationConfigModule,
    AUTH_CONFIG,
    DATABASE_CONFIG,
} from './application-config.module';
import { type RuntimePolicy, type StartupConfig } from './runtime.config';
import { startRuntime } from './startup';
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
        startRuntime(local, initialize, undefined, read),
    ).rejects.toThrow('adapter unavailable');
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
            isolated,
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
    ).rejects.toThrow('adapter unavailable');
    expect(read).toHaveBeenCalledTimes(1);
    expect(initialize).not.toHaveBeenCalled();
    expect(Resend).not.toHaveBeenCalled();
});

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
    const initialize = jest.fn(async (config: StartupConfig) => {
        expect(config.port).toBe(8000);
        expect(config.frontend).toBe(input.FRONTEND_ORIGIN);
        const module = await Test.createTestingModule({
            imports: [ApplicationConfigModule.register(config), EmailModule],
        }).compile();
        try {
            expect(module.get<StartupConfig['auth']>(AUTH_CONFIG)).toBe(
                config.auth,
            );
            const options = typeormConfig(
                module.get<StartupConfig['database']>(DATABASE_CONFIG),
            );
            expect(options).toEqual({
                ...config.database,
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
