import type { Setting } from './config.types';

type FailureReason =
    | 'required setting missing'
    | 'unsupported environment'
    | 'incompatible environment'
    | 'conflicting Local file identity'
    | 'cannot load Local configuration'
    | 'credential forbidden for this process'
    | 'database environment overrides forbidden'
    | 'automatic synchronization forbidden'
    | 'malformed PostgreSQL connection'
    | 'trusted database policy missing or incompatible'
    | 'unapproved database target'
    | 'database transport policy mismatch'
    | 'connection parameters forbidden'
    | 'mandatory channel binding unsupported'
    | 'setting forbidden for this process'
    | 'unapproved Local listener'
    | 'unapproved frontend origin'
    | 'cookie transport mismatch'
    | 'unapproved cookie scope'
    | 'invalid signing material'
    | 'distinct signing keys required'
    | 'unsupported lifetime'
    | 'incompatible mail mode'
    | 'invalid sender'
    | 'invalid provider credential'
    | 'selected adapter unavailable'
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
