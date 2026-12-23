import { isEmail } from 'class-validator';
import { ConfigurationError } from './config-error';
import type { Environment, EnvironmentInputs } from './config.types';
import { databaseConfig, type DatabasePolicy } from './database.config';
import { portNumber, required, validateIdentity } from './environment.config';
import { localOriginPolicy } from './policies/local-origin.policy';
import { browserSettings, type OriginPolicy } from './policies/origin.policy';

export interface RuntimePolicy {
    readonly database: DatabasePolicy;
    readonly origin: OriginPolicy;
}

const placeholder = /^(?:<.*>|replace[_-]?me|changeme)$/i;
function signingKey(
    input: EnvironmentInputs,
    key: 'JWT_SECRET' | 'JWT_REFRESH_SECRET',
) {
    const value = required(input, key);
    if (
        Buffer.byteLength(value.trim()) < 32 ||
        placeholder.test(value.trim())
    ) {
        throw new ConfigurationError(key, 'invalid signing material');
    }
    return value;
}

// Only whole-unit representations of the approved lifetimes are valid.
function lifetimes(input: EnvironmentInputs) {
    if (!['15m', '900s'].includes(required(input, 'JWT_EXPIRES_IN'))) {
        throw new ConfigurationError('JWT_EXPIRES_IN', 'unsupported lifetime');
    }
    if (
        !['1d', '24h', '1440m', '86400s'].includes(
            required(input, 'JWT_REFRESH_EXPIRES_IN'),
        )
    ) {
        throw new ConfigurationError(
            'JWT_REFRESH_EXPIRES_IN',
            'unsupported lifetime',
        );
    }
    return { accessSeconds: 900, refreshSeconds: 86400 };
}

function mailSettings(input: EnvironmentInputs, environment: Environment) {
    for (const key of ['RESEND_BASE_URL', 'RESEND_USER_AGENT'] as const) {
        if (input[key] !== undefined)
            throw new ConfigurationError(
                key,
                'setting forbidden for this process',
            );
    }
    const mode = required(input, 'MAIL_MODE');
    const allowed =
        environment === 'production'
            ? mode === 'resend'
            : mode === 'capture' || (environment === 'test' && mode === 'fake');
    if (!allowed)
        throw new ConfigurationError('MAIL_MODE', 'incompatible mail mode');
    if (mode !== 'resend' && input.RESEND_API_KEY !== undefined) {
        throw new ConfigurationError(
            'RESEND_API_KEY',
            'credential forbidden for this process',
        );
    }
    if (mode === 'fake' && input.EMAIL_FROM === undefined)
        return Object.freeze({ mode: 'fake' } as const);
    const sender = required(input, 'EMAIL_FROM');
    if (
        !isEmail(sender) ||
        (mode !== 'resend' && !sender.endsWith('.invalid'))
    ) {
        throw new ConfigurationError('EMAIL_FROM', 'invalid sender');
    }
    if (mode === 'resend') {
        const key = required(input, 'RESEND_API_KEY');
        if (placeholder.test(key) || /\s/.test(key))
            throw new ConfigurationError(
                'RESEND_API_KEY',
                'invalid provider credential',
            );
        return Object.freeze({ mode: 'resend', sender, key } as const);
    }
    return Object.freeze({
        mode: mode === 'fake' ? 'fake' : 'capture',
        sender,
    } as const);
}

export function runtimeConfig(
    input: EnvironmentInputs,
    trusted?: RuntimePolicy,
) {
    const environment = validateIdentity(input);
    const database = databaseConfig(input, 'runtime', trusted?.database);
    const port = portNumber(input);
    if (environment === 'local' && port !== localOriginPolicy.port)
        throw new ConfigurationError('PORT', 'unapproved Local listener');
    const { frontend, secure, domain } = browserSettings(
        input,
        environment,
        trusted?.origin,
    );
    const accessSecret = signingKey(input, 'JWT_SECRET');
    const refreshSecret = signingKey(input, 'JWT_REFRESH_SECRET');
    if (accessSecret === refreshSecret)
        throw new ConfigurationError(
            'JWT_REFRESH_SECRET',
            'distinct signing keys required',
        );
    const auth = Object.freeze({
        accessSecret,
        refreshSecret,
        ...lifetimes(input),
        production: environment === 'production',
        secure,
        domain,
    });
    const mail = mailSettings(input, environment);
    return Object.freeze({ environment, port, frontend, database, auth, mail });
}

// DSH-43 will supply the capture and fake adapters. Never fall back to live delivery.
export function startupConfig(
    input: EnvironmentInputs,
    trusted?: RuntimePolicy,
) {
    const config = runtimeConfig(input, trusted);
    if (config.mail.mode !== 'resend')
        throw new ConfigurationError(
            'MAIL_MODE',
            'selected adapter unavailable',
        );
    return Object.freeze({ ...config, mail: config.mail });
}

export type StartupConfig = ReturnType<typeof startupConfig>;
