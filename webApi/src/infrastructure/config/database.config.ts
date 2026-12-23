import { isIP } from 'node:net';

import { ConfigurationError } from './config-error';
import type { Environment, EnvironmentInputs } from './config.types';
import {
    required,
    strictBoolean,
    validateIdentity,
} from './environment.config';
import { localDatabasePolicy } from './policies/local-database.policy';

type Purpose = 'runtime' | 'migration';
type ConnectionKey = 'DATABASE_URL' | 'MIGRATION_DATABASE_URL';

// Supplied by the isolated harness or protected deployment boundary, never by URL parsing.
export interface DatabasePolicy {
    readonly environment: Environment;
    readonly purpose: Purpose;
    readonly host: string;
    readonly port: number;
    readonly database: string;
    readonly username: string;
    readonly tls: boolean;
    readonly allowRequireMode?: boolean;
}

const driverOverrides = [
    'NODE_PG_FORCE_NATIVE',
    'PGHOST',
    'PGHOSTADDR',
    'PGPORT',
    'PGDATABASE',
    'PGUSER',
    'PGPASSWORD',
    'PGPASSFILE',
    'PGSERVICE',
    'PGSERVICEFILE',
    'PGOPTIONS',
    'PGREPLICATION',
    'PGSSLMODE',
    'PGREQUIRESSL',
    'PGSSLKEY',
    'PGSSLCERT',
    'PGSSLROOTCERT',
    'PGSSLCRL',
    'PGCHANNELBINDING',
    'PGAPPNAME',
    'PGFALLBACK_APPLICATION_NAME',
    'PGCLIENT_ENCODING',
    'PGCLIENTENCODING',
    'PGBINARY',
    'PGCONNECT_TIMEOUT',
    'PGSTATEMENT_TIMEOUT',
    'PGLOCK_TIMEOUT',
    'PGIDLE_IN_TRANSACTION_SESSION_TIMEOUT',
    'PGQUERY_TIMEOUT',
];

function validateOverrides(input: EnvironmentInputs, key: ConnectionKey) {
    if (
        driverOverrides.some((name) => input[name] !== undefined) ||
        input.NODE_TLS_REJECT_UNAUTHORIZED === '0'
    ) {
        throw new ConfigurationError(
            key,
            'database environment overrides forbidden',
        );
    }
    if (
        input.DATABASE_SYNCHRONIZE !== undefined &&
        input.DATABASE_SYNCHRONIZE !== 'false'
    ) {
        throw new ConfigurationError(
            'DATABASE_SYNCHRONIZE',
            'automatic synchronization forbidden',
        );
    }
}

function parseConnection(raw: string, key: ConnectionKey) {
    // Reject extra path segments before URL normalizes dot segments.
    if (
        !/^postgres(?:ql)?:\/\/[^/?#]+\/[^/?#]+(?:\?[^#]*)?$/.test(raw) ||
        /[\s\\\p{Cc}]/u.test(raw) ||
        /%(?![\da-f]{2})/i.test(raw)
    ) {
        throw new ConfigurationError(key, 'malformed PostgreSQL connection');
    }
    try {
        const url = new URL(raw);
        return {
            url,
            username: decodeURIComponent(url.username),
            password: decodeURIComponent(url.password),
            database: decodeURIComponent(url.pathname.slice(1)),
        };
    } catch {
        // Native parser errors can contain the full credential-bearing input.
        throw new ConfigurationError(key, 'malformed PostgreSQL connection');
    }
}

export function databaseConfig(
    input: EnvironmentInputs,
    purpose: Purpose,
    trusted?: DatabasePolicy,
) {
    const environment = validateIdentity(input);
    const runtime = purpose === 'runtime';
    const key = runtime ? 'DATABASE_URL' : 'MIGRATION_DATABASE_URL';
    const forbidden = runtime ? 'MIGRATION_DATABASE_URL' : 'DATABASE_URL';
    if (input[forbidden] !== undefined) {
        throw new ConfigurationError(
            forbidden,
            'credential forbidden for this process',
        );
    }
    validateOverrides(input, key);
    const tls = strictBoolean(input, 'DATABASE_SSL');
    const raw = required(input, key);
    const { url, username, password, database } = parseConnection(raw, key);
    if (url.searchParams.getAll('channel_binding').includes('require')) {
        throw new ConfigurationError(
            key,
            'mandatory channel binding unsupported',
        );
    }

    const policy =
        environment === 'local' ? localDatabasePolicy[purpose] : trusted;
    if (
        !policy ||
        policy.environment !== environment ||
        policy.purpose !== purpose
    ) {
        throw new ConfigurationError(
            key,
            'trusted database policy missing or incompatible',
        );
    }
    if (tls !== policy.tls || (environment === 'production' && !tls)) {
        throw new ConfigurationError(
            'DATABASE_SSL',
            'database transport policy mismatch',
        );
    }
    // Exact query matching also rejects duplicate keys, empty queries and additional options.
    if (
        raw.includes('?') &&
        !(
            tls &&
            policy.allowRequireMode === true &&
            url.search === '?sslmode=require'
        )
    ) {
        throw new ConfigurationError(key, 'connection parameters forbidden');
    }

    const host = url.hostname;
    const port = Number(url.port);
    if (
        !host ||
        !port ||
        !username.trim() ||
        !database.trim() ||
        !password.trim() ||
        /[\p{Cc}]/u.test(username + database + password) ||
        /^(?:<.*>|changeme|replace[_-]?me)$/i.test(password)
    ) {
        throw new ConfigurationError(key, 'malformed PostgreSQL connection');
    }
    if (
        host !== policy.host ||
        port !== policy.port ||
        username !== policy.username ||
        database !== policy.database ||
        (tls && (isIP(host) || host.startsWith('['))) ||
        (environment !== 'local' &&
            (host === localDatabasePolicy.runtime.host ||
                database === localDatabasePolicy.runtime.database))
    ) {
        throw new ConfigurationError(key, 'unapproved database target');
    }

    // Never forward the URL or extra driver options. pg can replace explicit TLS options
    // when it parses a connection string.
    return Object.freeze({
        type: 'postgres' as const,
        host,
        port,
        username,
        password,
        database,
        ssl: tls ? Object.freeze({ rejectUnauthorized: true }) : false,
        synchronize: false as const,
    });
}
