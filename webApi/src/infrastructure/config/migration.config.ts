import { ConfigurationError } from './config-error';
import type { EnvironmentInputs } from './config.types';
import { databaseConfig, type DatabasePolicy } from './database.config';
import { validateIdentity } from './environment.config';

// Dedicated process bindings only. Never call the Runtime file loader here.
export function migrationConfig(
    input: EnvironmentInputs,
    trusted?: DatabasePolicy,
) {
    const environment = validateIdentity(input);
    for (const key of [
        'JWT_SECRET',
        'JWT_REFRESH_SECRET',
        'RESEND_API_KEY',
        'RESEND_BASE_URL',
        'RESEND_USER_AGENT',
        'MAIL_MODE',
        'EMAIL_FROM',
        'FRONTEND_ORIGIN',
        'FRONTEND_ORIGIN_WWW',
    ] as const) {
        if (input[key] !== undefined)
            throw new ConfigurationError(
                key,
                'setting forbidden for this process',
            );
    }
    const database = databaseConfig(input, 'migration', trusted);
    return Object.freeze({ environment, database });
}
