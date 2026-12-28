import { ConfigurationError, configurationDiagnostic } from './config-error';
import { runtimeConfig, type RuntimePolicy } from './runtime.config';

const local = {
    APP_ENV: 'local',
    NODE_ENV: 'development',
    PORT: '4000',
    DATABASE_URL:
        'postgres://doshka_runtime:synthetic@database:5432/doshka_local',
    DATABASE_SSL: 'false',
    FRONTEND_ORIGIN: 'http://localhost:5173',
    JWT_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'b'.repeat(32),
    JWT_EXPIRES_IN: '15m',
    JWT_REFRESH_EXPIRES_IN: '24h',
    COOKIE_SECURE: 'false',
    MAIL_MODE: 'capture',
    EMAIL_FROM: 'sender@example.invalid',
};

function fixture(environment: 'test' | 'production') {
    const live = environment === 'production';
    const frontend = live
        ? 'https://release.example.invalid'
        : 'https://client.test.invalid';
    const policy: RuntimePolicy = {
        database: {
            environment,
            purpose: 'runtime',
            host: 'db.synthetic.invalid',
            port: 5432,
            database: 'synthetic',
            username: 'reader',
            tls: true,
        },
        origin: {
            environment,
            frontend,
            secure: true,
            reservedProductionDomain: live
                ? undefined
                : 'release.example.invalid',
            apiHost: live ? 'api.release.example.invalid' : undefined,
        },
    };
    const input = {
        ...local,
        APP_ENV: environment,
        NODE_ENV: environment,
        FRONTEND_ORIGIN: frontend,
        DATABASE_URL:
            'postgresql://reader:synthetic@db.synthetic.invalid:5432/synthetic',
        DATABASE_SSL: 'true',
        COOKIE_SECURE: 'true',
        MAIL_MODE: live ? 'resend' : 'fake',
        RESEND_API_KEY: live ? 'synthetic' : undefined,
    };
    return { input, policy };
}

test('Local startup accepts capture configuration', () => {
    const config = runtimeConfig(local);
    expect(config).toMatchObject({
        environment: 'local',
        port: 4000,
        frontend: local.FRONTEND_ORIGIN,
        auth: {
            production: false,
            secure: false,
            domain: undefined,
            accessSeconds: 900,
            refreshSeconds: 86400,
        },
        mail: { mode: 'capture', sender: local.EMAIL_FROM },
    });
    expect(config.mail).not.toHaveProperty('key');
    for (const part of [config, config.auth, config.mail])
        expect(Object.isFrozen(part)).toBe(true);
});
test.each(Object.keys(local))('Local requires %s', (key) => {
    for (const value of [undefined, '', '  '])
        expect(() => runtimeConfig({ ...local, [key]: value })).toThrow(
            ConfigurationError,
        );
});
test.each([
    ['PORT', '4001'],
    ['FRONTEND_ORIGIN', 'http://127.0.0.1:5173'],
    ['FRONTEND_ORIGIN_WWW', ''],
    ['COOKIE_SECURE', 'true'],
    ['COOKIE_SECURE', 'False'],
    ['COOKIE_DOMAIN', 'localhost'],
    ['JWT_SECRET', 'a'.repeat(31)],
    ['JWT_REFRESH_SECRET', local.JWT_SECRET],
    ['JWT_SECRET', '<replace-this-placeholder-with-a-secret>'],
    ['JWT_EXPIRES_IN', '900'],
    ['JWT_EXPIRES_IN', '015m'],
    ['JWT_EXPIRES_IN', '15.0m'],
    ['JWT_EXPIRES_IN', '16m'],
    ['JWT_REFRESH_EXPIRES_IN', '0h'],
    ['JWT_REFRESH_EXPIRES_IN', '-24h'],
    ['JWT_REFRESH_EXPIRES_IN', '1h'],
    ['JWT_REFRESH_EXPIRES_IN', '7d'],
    ['MAIL_MODE', 'fake'],
    ['MAIL_MODE', 'resend'],
    ['EMAIL_FROM', 'bad'],
    ['EMAIL_FROM', 'mail@example.com'],
    ['RESEND_API_KEY', ''],
    ['RESEND_BASE_URL', 'https://example.invalid'],
    ['RESEND_USER_AGENT', 'custom'],
    ['MIGRATION_DATABASE_URL', 'forbidden'],
])('reject invalid Local %s', (key, value) => {
    expect(() => runtimeConfig({ ...local, [key]: value })).toThrow(key);
});
test('normalizes equivalent units and measures preserved signing keys in bytes', () => {
    const key = 'é'.repeat(16);
    const { auth } = runtimeConfig({
        ...local,
        JWT_SECRET: key,
        JWT_EXPIRES_IN: '900s',
        JWT_REFRESH_EXPIRES_IN: '1d',
    });
    expect(auth).toMatchObject({
        accessSecret: key,
        accessSeconds: 900,
        refreshSeconds: 86400,
    });
});

test.each(['test', 'production'] as const)(
    '%s requires independent database and origin bindings',
    (environment) => {
        const { input, policy } = fixture(environment);
        expect(() => runtimeConfig(input)).toThrow('policy');
        expect(() =>
            runtimeConfig(input, {
                ...policy,
                origin: {
                    ...policy.origin,
                    environment: environment === 'test' ? 'production' : 'test',
                },
            }),
        ).toThrow('FRONTEND_ORIGIN');
        expect(() =>
            runtimeConfig({ ...input, COOKIE_SECURE: 'false' }, policy),
        ).toThrow('COOKIE_SECURE');
    },
);
test.each([
    'http://localhost:5173',
    'https://release.example.invalid',
    'https://www.release.example.invalid',
    'https://release.example.invalid.',
    'https://client.test.invalid/path',
    'https://*.test.invalid',
    'ftp://client.test.invalid',
    'https://user@client.test.invalid',
    'https://client.test.invalid?x',
    '*',
    'invalid',
])('Test rejects unsafe origin even in matching descriptor %s', (frontend) => {
    const { input, policy } = fixture('test');
    expect(() =>
        runtimeConfig(
            { ...input, FRONTEND_ORIGIN: frontend },
            { ...policy, origin: { ...policy.origin, frontend } },
        ),
    ).toThrow('FRONTEND_ORIGIN');
});
test('Test startup accepts fake without a sender or isolated capture', () => {
    const { input, policy } = fixture('test');
    const fake = { ...input, EMAIL_FROM: undefined };
    expect(runtimeConfig(fake, policy).mail.mode).toBe('fake');
    const capture = { ...input, MAIL_MODE: 'capture' };
    expect(runtimeConfig(capture, policy).mail.mode).toBe('capture');
    expect(() =>
        runtimeConfig({ ...input, RESEND_API_KEY: 'synthetic' }, policy),
    ).toThrow('RESEND_API_KEY');
    expect(() =>
        runtimeConfig({ ...input, MAIL_MODE: 'resend' }, policy),
    ).toThrow('MAIL_MODE');
});
test('only fully validated Production settings can select live mail', () => {
    const { input, policy } = fixture('production');
    const config = runtimeConfig(input, policy);
    expect(config.mail).toMatchObject({
        mode: 'resend',
        key: 'synthetic',
        sender: input.EMAIL_FROM,
    });
    expect(config.auth).toMatchObject({
        production: true,
        secure: true,
        domain: undefined,
    });
    for (const key of ['RESEND_API_KEY', 'EMAIL_FROM'])
        expect(() =>
            runtimeConfig({ ...input, [key]: undefined }, policy),
        ).toThrow(key);
    for (const mode of ['capture', 'fake'])
        expect(() =>
            runtimeConfig({ ...input, MAIL_MODE: mode }, policy),
        ).toThrow('MAIL_MODE');
    expect(() =>
        runtimeConfig({ ...input, RESEND_BASE_URL: 'override' }, policy),
    ).toThrow('RESEND_BASE_URL');
    expect(() =>
        runtimeConfig(
            {
                ...input,
                FRONTEND_ORIGIN_WWW: 'https://www.release.example.invalid',
            },
            policy,
        ),
    ).toThrow('FRONTEND_ORIGIN_WWW');
    const scoped = { ...input, COOKIE_DOMAIN: 'api.release.example.invalid' };
    expect(() => runtimeConfig(scoped, policy)).toThrow('COOKIE_DOMAIN');
    expect(
        runtimeConfig(scoped, {
            ...policy,
            origin: {
                ...policy.origin,
                cookieDomain: 'api.release.example.invalid',
            },
        }).auth.domain,
    ).toBe('api.release.example.invalid');
});
test('diagnostics omit invalid values', () => {
    const canary = 'private-canary';
    for (const key of [
        'JWT_SECRET',
        'JWT_REFRESH_EXPIRES_IN',
        'FRONTEND_ORIGIN',
        'RESEND_API_KEY',
        'EMAIL_FROM',
    ]) {
        try {
            runtimeConfig({ ...local, [key]: canary });
            throw new Error('Expected rejection');
        } catch (error: unknown) {
            expect(configurationDiagnostic(error)).toContain(key);
            expect(String(error)).not.toContain(canary);
        }
    }
});

test('Production policy controls the deployment independently of candidate inputs', () => {
    const { input, policy } = fixture('production');
    const alternate = {
        ...policy,
        origin: {
            ...policy.origin,
            frontend: 'https://app.other.invalid',
            apiHost: 'api.other.invalid',
            cookieDomain: 'api.other.invalid',
        },
    };
    expect(() => runtimeConfig(input, alternate)).toThrow('FRONTEND_ORIGIN');
    const changed = {
        ...input,
        FRONTEND_ORIGIN: 'https://app.other.invalid',
        COOKIE_DOMAIN: 'api.other.invalid',
    };
    expect(runtimeConfig(changed, alternate).auth.domain).toBe(
        'api.other.invalid',
    );
    expect(() => runtimeConfig(changed, policy)).toThrow('FRONTEND_ORIGIN');
    expect(() =>
        runtimeConfig(
            { ...changed, COOKIE_DOMAIN: 'other.invalid' },
            alternate,
        ),
    ).toThrow('COOKIE_DOMAIN');
});
test('matching metadata cannot permit insecure Production transport', () => {
    const { input, policy } = fixture('production');
    const frontend = 'http://release.example.invalid';
    expect(() =>
        runtimeConfig(
            { ...input, FRONTEND_ORIGIN: frontend, COOKIE_SECURE: 'false' },
            {
                ...policy,
                origin: { ...policy.origin, frontend, secure: false },
            },
        ),
    ).toThrow('FRONTEND_ORIGIN');
});
test('Test isolation requires independent reserved domain metadata', () => {
    const { input, policy } = fixture('test');
    expect(() =>
        runtimeConfig(input, {
            ...policy,
            origin: { ...policy.origin, reservedProductionDomain: undefined },
        }),
    ).toThrow('FRONTEND_ORIGIN');
});
test.each([
    '*.example.invalid',
    'example.invalid',
    'api.release.example.invalid:443',
    'https://api.release.example.invalid',
    '',
])('cookie scope cannot exceed the approved API host %s', (cookieDomain) => {
    const { input, policy } = fixture('production');
    expect(() =>
        runtimeConfig(
            { ...input, COOKIE_DOMAIN: cookieDomain },
            { ...policy, origin: { ...policy.origin, cookieDomain } },
        ),
    ).toThrow('COOKIE_DOMAIN');
});

test('only managed Local capture selects Mailpit', () => {
    const managed = { ...local, DOSHKA_MANAGED_RUNTIME: 'true' };
    expect(runtimeConfig(managed).mail).toEqual({
        mode: 'mailpit',
        sender: local.EMAIL_FROM,
    });
    expect(runtimeConfig(local).mail.mode).toBe('capture');
    expect(() => runtimeConfig({ ...managed, MAIL_MODE: 'mailpit' })).toThrow(
        'MAIL_MODE',
    );
});
