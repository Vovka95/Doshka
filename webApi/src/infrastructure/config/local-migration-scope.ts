import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { isIPv4 } from 'node:net';
import { join, resolve } from 'node:path';
import type { QueryRunner } from 'typeorm';

export const initialMigration = 'InitSchema1772654285985';

export type ManifestEntry = { name: string; sha256: string };
export type LocalMigrationScope = {
    image: string;
    address: string;
    started: string;
    initial: boolean;
    manifest: ManifestEntry[];
    history: string[];
    hasHistory: boolean;
    pending: string[];
};

export function compiledManifest(
    directory = resolve(__dirname, '../../migrations'),
): ManifestEntry[] {
    return readdirSync(directory)
        .filter((file) => file.endsWith('.js'))
        .sort()
        .map((file) => {
            const match = /^(\d{13})-([A-Za-z][A-Za-z0-9]*)\.js$/.exec(file);
            if (!match)
                throw new Error('Unexpected compiled migration filename');
            return {
                name: match[2] + match[1],
                sha256: createHash('sha256')
                    .update(readFileSync(join(directory, file)))
                    .digest('hex'),
            };
        });
}

function names(value: unknown): value is string[] {
    return (
        Array.isArray(value) &&
        value.every(
            (name) =>
                typeof name === 'string' &&
                /^[A-Za-z][A-Za-z0-9]*\d{13}$/.test(name),
        ) &&
        new Set(value).size === value.length
    );
}

export function parseLocalMigrationScope(text: string): LocalMigrationScope {
    const value = JSON.parse(text) as LocalMigrationScope;
    if (
        !value ||
        !/^sha256:[0-9a-f]{64}$/.test(value.image) ||
        typeof value.address !== 'string' ||
        !isIPv4(value.address) ||
        !/^\d{10}\.\d{6}$/.test(value.started) ||
        typeof value.initial !== 'boolean' ||
        typeof value.hasHistory !== 'boolean' ||
        !names(value.history) ||
        !names(value.pending) ||
        value.pending.length === 0 ||
        (!value.hasHistory && value.history.length > 0) ||
        !Array.isArray(value.manifest) ||
        !names(value.manifest.map((entry) => entry?.name)) ||
        !value.manifest.every((entry) => /^[0-9a-f]{64}$/.test(entry.sha256))
    ) {
        throw new Error('Invalid approved Local migration scope');
    }
    return value;
}

export async function verifyLocalMigrationScope(
    runner: Pick<QueryRunner, 'query'>,
    scope: LocalMigrationScope,
    loadedNames: string[],
    manifest = compiledManifest(),
): Promise<void> {
    const manifestNames = manifest.map((entry) => entry.name);
    const same = (left: unknown, right: unknown) =>
        JSON.stringify(left) === JSON.stringify(right);
    if (
        !same(manifest, scope.manifest) ||
        !same(manifestNames, loadedNames) ||
        !same(manifestNames, [...scope.history, ...scope.pending]) ||
        (scope.initial &&
            (scope.hasHistory || !same(scope.pending, [initialMigration])))
    ) {
        throw new Error('Approved Local migration artifact or batch changed');
    }
    const [state] = (await runner.query(
        `SELECT host(inet_server_addr()) = $1
            AND extract(epoch FROM pg_postmaster_start_time())::text = $2
            AND inet_server_port() = 5432 AS target,
            to_regclass('public.migrations') IS NOT NULL AS "hasHistory",
            (SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace) = 0
                AND (SELECT count(*) FROM pg_type WHERE typnamespace = 'public'::regnamespace) = 0 AS empty`,
        [scope.address, scope.started],
    )) as { target: boolean; hasHistory: boolean; empty: boolean }[];
    if (
        !state?.target ||
        state.hasHistory !== scope.hasHistory ||
        (scope.initial && !state.empty)
    ) {
        throw new Error('Approved Local migration target or schema changed');
    }
    const history = state.hasHistory
        ? ((await runner.query(
              'SELECT name, timestamp::text FROM public.migrations ORDER BY id',
          )) as { name: string; timestamp: string }[])
        : [];
    if (
        !same(
            history,
            scope.history.map((name) => ({ name, timestamp: name.slice(-13) })),
        )
    ) {
        throw new Error('Approved Local migration history changed');
    }
}
