import { lookup } from 'node:dns/promises';
import type { DataSource } from 'typeorm';
import { fixturePolicy, assertFixtureSession } from './live-target';

const cases = {
    plaintext: { tls: false, error: undefined },
    trusted: { tls: true, error: undefined },
    'untrusted-issuer': {
        tls: true,
        error: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
    },
    'wrong-hostname': { tls: true, error: 'ERR_TLS_CERT_ALTNAME_INVALID' },
    'tls-unavailable': {
        tls: true,
        error: 'The server does not support SSL connections',
    },
} as const;

export function fixtureTransport(
    input: NodeJS.ProcessEnv,
    purpose: 'runtime' | 'migration',
) {
    const scenario = input.DB_FIXTURE_TRANSPORT_CASE;
    switch (scenario) {
        case 'plaintext':
        case 'trusted':
        case 'untrusted-issuer':
        case 'wrong-hostname':
        case 'tls-unavailable': {
            const { tls, error } = cases[scenario];
            return {
                target: fixturePolicy(
                    input,
                    purpose,
                    tls ? 'tls' : 'plaintext',
                ),
                expectedError: error,
            };
        }
        default:
            throw new Error('Select a PostgreSQL fixture transport case.');
    }
}

function connectionError(error: unknown) {
    if (typeof error !== 'object' || !error) return undefined;
    if ('code' in error) return error.code;
    if (
        'message' in error &&
        error.message === cases['tls-unavailable'].error
    ) {
        return error.message;
    }
}

export async function verifyFixtureTransport(
    source: DataSource,
    { target, expectedError }: ReturnType<typeof fixtureTransport>,
) {
    const addresses = await lookup(target.host, { all: true });
    if (
        addresses.length === 0 ||
        addresses.some(
            ({ address }) => address !== '127.0.0.1' && address !== '::1',
        )
    ) {
        throw new Error(
            'PostgreSQL fixture host must resolve only to loopback.',
        );
    }

    try {
        await source.initialize();
    } catch (error) {
        const actualError = connectionError(error);
        if (!expectedError || actualError !== expectedError) {
            throw new Error(
                `Unexpected PostgreSQL fixture connection outcome (${typeof actualError === 'string' ? actualError : 'unknown error'}).`,
            );
        }
        return;
    }

    const runner = source.createQueryRunner();
    try {
        await assertFixtureSession(runner, target);
        if (expectedError) {
            throw new Error(
                'PostgreSQL accepted a connection expected to fail.',
            );
        }
        const [transport] = (await runner.query(
            'SELECT ssl FROM pg_catalog.pg_stat_ssl WHERE pid = pg_backend_pid()',
        )) as { ssl: boolean }[];
        if (transport?.ssl !== target.tls) {
            throw new Error(
                'PostgreSQL reported an unexpected session transport.',
            );
        }
    } finally {
        await runner.release();
        await source.destroy();
    }
}
