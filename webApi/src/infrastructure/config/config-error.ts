import type { Setting } from './config.types';

type FailureReason =
    | 'required setting missing'
    | 'unsupported environment'
    | 'incompatible environment'
    | 'conflicting Local file identity'
    | 'cannot load Local configuration'
    | 'expected true or false'
    | 'expected a decimal port from 1 to 65535';

export class ConfigurationError extends Error {
    constructor(setting: Setting, reason: FailureReason) {
        super(`${setting} — ${reason}`);
        this.name = 'ConfigurationError';
    }
}

export function configurationDiagnostic(error: unknown): string {
    return error instanceof ConfigurationError
        ? error.message
        : 'Configuration initialization failed';
}
