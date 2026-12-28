import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { QueryRunner } from 'typeorm';
import {
    compiledManifest,
    initialMigration,
    parseLocalMigrationScope,
    verifyLocalMigrationScope,
    type LocalMigrationScope,
} from './local-migration-scope';

type Query = QueryRunner['query'];

const manifest = [{ name: initialMigration, sha256: 'a'.repeat(64) }];
const scope: LocalMigrationScope = {
    image: `sha256:${'b'.repeat(64)}`,
    address: '172.20.0.2',
    started: '1772654285.123456',
    initial: true,
    manifest,
    history: [],
    hasHistory: false,
    pending: [initialMigration],
};

test('the manifest hashes the compiled file without importing or executing it', () => {
    const directory = mkdtempSync(join(tmpdir(), 'doshka-manifest-'));
    try {
        const file = join(directory, '1772654285985-InitSchema.js');
        writeFileSync(file, 'throw new Error("must not execute");');
        const before = compiledManifest(directory);
        expect(before[0].name).toBe(initialMigration);
        writeFileSync(file, 'throw new Error("a different artifact");');
        expect(compiledManifest(directory)).not.toEqual(before);
    } finally {
        rmSync(directory, { recursive: true, force: true });
    }
});

test('the approved bootstrap scope reads catalog metadata without history DDL', async () => {
    const query = jest
        .fn<ReturnType<Query>, Parameters<Query>>()
        .mockResolvedValue([
            { target: true, hasHistory: false, empty: true, privileges: true },
        ]);
    await verifyLocalMigrationScope(
        { query },
        parseLocalMigrationScope(JSON.stringify(scope)),
        [initialMigration],
        manifest,
    );
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toMatch(/^SELECT/);
    expect(query.mock.calls[0][0]).toContain(
        'NOT EXISTS (SELECT FROM pg_default_acl)',
    );
    expect(query.mock.calls[0][0]).toContain('has_schema_privilege');
    expect(query.mock.calls[0][0]).toContain('pg_auth_members');
    expect(query.mock.calls[0][0]).not.toMatch(
        /\b(CREATE|ALTER|INSERT|UPDATE|DELETE)\b/,
    );
});

test.each([false, null, undefined])(
    'rejects unsafe or incomplete locked privilege evidence (%s)',
    async (privileges) => {
        const query = jest
            .fn()
            .mockResolvedValue([
                { target: true, hasHistory: false, empty: true, privileges },
            ]);
        await expect(
            verifyLocalMigrationScope(
                { query },
                scope,
                [initialMigration],
                manifest,
            ),
        ).rejects.toThrow('privileges changed');
        expect(query).toHaveBeenCalledTimes(1);
    },
);

test('artifact content or loaded migration drift prevents querying the database', async () => {
    const query = jest.fn();
    await expect(
        verifyLocalMigrationScope(
            { query },
            scope,
            [initialMigration],
            [{ name: initialMigration, sha256: 'c'.repeat(64) }],
        ),
    ).rejects.toThrow('artifact or batch changed');
    await expect(
        verifyLocalMigrationScope({ query }, scope, [], manifest),
    ).rejects.toThrow('artifact or batch changed');
    expect(query).not.toHaveBeenCalled();
});

test.each([
    { target: false, hasHistory: false, empty: true },
    { target: true, hasHistory: true, empty: true },
    { target: true, hasHistory: false, empty: false },
])('target, history table, and schema drift block execution', async (row) => {
    const query = jest.fn().mockResolvedValue([row]);
    await expect(
        verifyLocalMigrationScope(
            { query },
            scope,
            [initialMigration],
            manifest,
        ),
    ).rejects.toThrow('target or schema changed');
});

test('later migration history must match the exact reviewed rows', async () => {
    const next = 'Followup1772654285986';
    const nextManifest = [...manifest, { name: next, sha256: 'd'.repeat(64) }];
    const later = {
        ...scope,
        initial: false,
        hasHistory: true,
        history: [initialMigration],
        manifest: nextManifest,
        pending: [next],
    };
    const query = jest
        .fn<ReturnType<Query>, Parameters<Query>>()
        .mockResolvedValueOnce([
            { target: true, hasHistory: true, empty: false, privileges: true },
        ])
        .mockResolvedValueOnce([
            { name: initialMigration, timestamp: '1772654285984' },
        ]);
    await expect(
        verifyLocalMigrationScope(
            { query },
            later,
            [initialMigration, next],
            nextManifest,
        ),
    ).rejects.toThrow('history changed');
    expect(query.mock.calls[1][0]).toMatch(
        /^SELECT name, timestamp::text FROM public.migrations/,
    );
    query
        .mockResolvedValueOnce([
            { target: true, hasHistory: true, empty: false, privileges: true },
        ])
        .mockResolvedValueOnce([
            { name: initialMigration, timestamp: '1772654285985' },
        ]);
    await verifyLocalMigrationScope(
        { query },
        later,
        [initialMigration, next],
        nextManifest,
    );
    query.mockResolvedValueOnce([
        { target: true, hasHistory: true, empty: false, privileges: false },
    ]);
    await expect(
        verifyLocalMigrationScope(
            { query },
            later,
            [initialMigration, next],
            nextManifest,
        ),
    ).rejects.toThrow('privileges changed');
    expect(query).toHaveBeenCalledTimes(5);
});
