import { isFQDN } from 'class-validator';
import { ConfigurationError } from '../config-error';
import type { Environment, EnvironmentInputs } from '../config.types';
import { required, strictBoolean } from '../environment.config';
import { localOriginPolicy } from './local-origin.policy';

export interface OriginPolicy {
    readonly environment: Environment;
    readonly frontend: string;
    readonly secure: boolean;
    // Supplied by the Test harness independently of the candidate frontend.
    readonly reservedProductionDomain?: string;
    // Explicit cookie scope also requires the deployment's approved API host.
    readonly apiHost?: string;
    readonly cookieDomain?: string;
}

function approvedOrigin(frontend: string, policy: OriginPolicy) {
    if (!URL.canParse(frontend)) return false;
    const url = new URL(frontend);
    if (
        url.origin !== frontend ||
        !['http:', 'https:'].includes(url.protocol) ||
        url.hostname.includes('*') ||
        url.hostname.endsWith('.')
    )
        return false;

    if (policy.environment === 'production') return url.protocol === 'https:';
    if (policy.environment === 'local') return true;

    const reserved = policy.reservedProductionDomain;
    if (!reserved || !isFQDN(reserved) || reserved !== reserved.toLowerCase())
        return false;
    return (
        frontend !== localOriginPolicy.frontend &&
        url.hostname !== reserved &&
        !url.hostname.endsWith('.' + reserved)
    );
}

export function browserSettings(
    input: EnvironmentInputs,
    environment: Environment,
    trusted?: OriginPolicy,
) {
    const policy: OriginPolicy | undefined =
        environment === 'local' ? localOriginPolicy : trusted;
    const frontend = required(input, 'FRONTEND_ORIGIN');
    if (
        !policy ||
        policy.environment !== environment ||
        policy.frontend !== frontend ||
        !approvedOrigin(frontend, policy)
    ) {
        throw new ConfigurationError(
            'FRONTEND_ORIGIN',
            'unapproved frontend origin',
        );
    }
    if (input.FRONTEND_ORIGIN_WWW !== undefined) {
        throw new ConfigurationError(
            'FRONTEND_ORIGIN_WWW',
            'unapproved frontend origin',
        );
    }
    const secure = strictBoolean(input, 'COOKIE_SECURE');
    if (
        secure !== policy.secure ||
        secure !== frontend.startsWith('https://')
    ) {
        throw new ConfigurationError(
            'COOKIE_SECURE',
            'cookie transport mismatch',
        );
    }
    const domain = input.COOKIE_DOMAIN;
    if (
        domain !== undefined &&
        (environment !== 'production' ||
            !isFQDN(domain) ||
            domain !== policy.apiHost ||
            domain !== policy.cookieDomain)
    ) {
        throw new ConfigurationError(
            'COOKIE_DOMAIN',
            'unapproved cookie scope',
        );
    }
    return { frontend, secure, domain };
}
