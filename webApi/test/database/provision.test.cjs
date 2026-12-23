const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const {
    existsSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');

const runId = 'a'.repeat(24);
const database = `doshka_fixture_${runId}`;
const fixture = {
    APP_ENV: 'test',
    DB_FIXTURE_RUN_ID: runId,
    POSTGRES_DB: database,
    POSTGRES_USER: 'fixture_admin',
    PGDATA: '/var/lib/postgresql/data/fixture',
    POSTGRES_PASSWORD: 'a'.repeat(64),
    DB_FIXTURE_RUNTIME_PASSWORD: 'b'.repeat(64),
    DB_FIXTURE_MIGRATION_PASSWORD: 'c'.repeat(64),
};

function provision(t, mode, overrides = {}) {
    const bin = mkdtempSync(join(tmpdir(), 'db-fixture-provision-'));
    t.after(() => rmSync(bin, { recursive: true }));
    const calls = join(bin, 'calls');
    const fakeCommand = [
        '#!/bin/sh',
        'printf "%s\\n" "${0##*/}" "$@" >> "$CALLS"',
        'exit "${FAKE_EXIT:-0}"',
        '',
    ].join('\n');
    for (const command of ['docker-entrypoint.sh', 'install', 'psql']) {
        writeFileSync(join(bin, command), fakeCommand, { mode: 0o700 });
    }
    writeFileSync(
        join(bin, 'stat'),
        '#!/bin/sh\nprintf "%s\\n" "${STORAGE:-tmpfs}"\n',
        { mode: 0o700 },
    );
    const { status, stderr } = spawnSync(
        '/bin/sh',
        [join(__dirname, 'provision.sh'), mode],
        {
            env: { ...fixture, PATH: bin, CALLS: calls, ...overrides },
            encoding: 'utf8',
        },
    );
    return {
        status,
        stderr,
        args: existsSync(calls)
            ? readFileSync(calls, 'utf8').trim().split('\n')
            : [],
    };
}

test('invalid target bindings cannot start PostgreSQL or reach psql', (t) => {
    for (const mode of ['start', 'bootstrap', 'grants', 'transition']) {
        for (const overrides of [
            { APP_ENV: '' },
            { APP_ENV: 'production' },
            { DB_FIXTURE_RUN_ID: '' },
            { DB_FIXTURE_RUN_ID: 'local' },
            { POSTGRES_DB: 'doshka_local' },
            { POSTGRES_USER: 'postgres' },
            { PGDATA: '/var/lib/postgresql/data' },
            { STORAGE: 'ext4' },
        ]) {
            const result = provision(t, mode, overrides);
            assert.equal(result.status, 1);
            assert.deepEqual(result.args, []);
        }
    }
});

test('startup rejects missing or shared fixture credentials', (t) => {
    for (const overrides of [
        { POSTGRES_PASSWORD: '' },
        { DB_FIXTURE_RUNTIME_PASSWORD: '' },
        { DB_FIXTURE_MIGRATION_PASSWORD: 'not-a-fixture-password' },
        { DB_FIXTURE_MIGRATION_PASSWORD: fixture.DB_FIXTURE_RUNTIME_PASSWORD },
    ]) {
        const result = provision(t, 'start', overrides);
        assert.equal(result.status, 1);
        assert.deepEqual(result.args, []);
    }
});

test('provisioning phases use the local socket and run the target guard first', (t) => {
    for (const mode of ['bootstrap', 'grants', 'transition']) {
        const result = provision(t, mode);
        assert.equal(result.status, 0);
        assert.deepEqual(result.args, [
            'psql',
            '-X',
            '--no-password',
            '--quiet',
            '--set=ON_ERROR_STOP=1',
            '--host=/var/run/postgresql',
            '--port=5432',
            '--username=fixture_admin',
            `--dbname=${database}`,
            `--set=fixture_database=${database}`,
            '--file=/db-fixture/sql/target.sql',
            `--file=/db-fixture/sql/${mode}.sql`,
        ]);
    }
});

test('a psql failure stops provisioning and emits a sanitized diagnostic', (t) => {
    const result = provision(t, 'grants', { FAKE_EXIT: '3' });
    assert.equal(result.status, 1);
    assert.equal(
        result.stderr,
        'PostgreSQL fixture grants failed. Check the isolated fixture and phase prerequisites.\n',
    );
});

test('plaintext startup stages a non-executable init hook before running the entrypoint', (t) => {
    const plaintext = provision(t, 'start');
    assert.equal(plaintext.status, 0);
    assert.deepEqual(plaintext.args, [
        'install',
        '-m',
        '0644',
        '/db-fixture/init.sh',
        '/docker-entrypoint-initdb.d/10-db-fixture.sh',
        'docker-entrypoint.sh',
        'postgres',
        '-c',
        `cluster_name=${database}`,
        '-c',
        'ssl=off',
    ]);
});

test('startup stops before invoking the entrypoint when hook staging fails', (t) => {
    const result = provision(t, 'start', { FAKE_EXIT: '1' });
    assert.equal(result.status, 1);
    assert.equal(
        result.stderr,
        'Could not stage the PostgreSQL fixture init hook.\n',
    );
    assert.equal(result.args[0], 'install');
    assert.ok(!result.args.includes('docker-entrypoint.sh'));
});

test('an unknown TLS mode fails closed before staging the init hook', (t) => {
    const invalid = provision(t, 'start', { DB_FIXTURE_SERVER_TLS: 'true' });
    assert.equal(invalid.status, 1);
    assert.deepEqual(invalid.args, []);
});
