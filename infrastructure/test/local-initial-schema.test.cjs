const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { managedDaily, prepareSchema, reviewedBatch } = require('../local-initial-schema.cjs');

const name = 'InitSchema1772654285985';
const history = [{ name, timestamp: '1772654285985' }];
const artifact = {
    image: 'sha256:' + 'a'.repeat(64),
    manifest: [{ name, sha256: 'b'.repeat(64) }],
};
const root = path.resolve(__dirname, '../..');

function fixture(state = 'unapplied', receipt = undefined) {
    const cluster = '123456';
    const record = { id: 'synthetic-installation', project: 'infrastructure', database: 'doshka_local' };
    const snapshot = {
        present: true,
        volumes: { db_data: 'verified-database-volume', pgadmin_data: 'verified-pgadmin-volume' },
        containers: { database: { address: '172.20.0.2' } },
    };
    const catalog = {
        cluster, started: '1772654285.123456',
        state, history: state === 'unapplied' ? null : history,
    };
    const calls = [];
    let saved = receipt === true ? JSON.stringify({ installation: record.id, cluster, artifact }) : receipt;
    const managed = {
        record, migrationIntent: {
            read: () => saved,
            write: (value) => { assert.equal(saved, undefined); saved = value; calls.push('record'); },
        },
        intent: { read: () => record.id },
        cluster: { read: () => cluster + '\nverified-database-volume' },
    };
    const ops = {
        target: { context: 'fixture', daemon: 'synthetic-daemon', endpoint: 'unix:///fixture.sock' },
        assertTarget() { calls.push('target'); },
        resources: () => structuredClone(snapshot),
        schema: () => structuredClone(catalog),
        artifact(image) { calls.push('artifact'); if (image) assert.equal(image, artifact.image); return artifact; },
        async confirm(kind, scope) { calls.push(kind); assert.equal(scope.cluster, cluster); },
        migrate(scope) {
            calls.push('migration');
            assert.equal(scope.image, artifact.image);
            assert.deepEqual(scope.manifest, artifact.manifest);
            assert.deepEqual(scope.history, []);
            assert.deepEqual(scope.pending, [name]);
            catalog.history = history;
            catalog.state = 'grants-pending';
        },
        grant() { calls.push('grants'); catalog.state = 'ready'; },
        runtime() { calls.push('runtime'); },
        startVerifiedDatabase() { calls.push('database-readiness'); return structuredClone(catalog); },
        startApps() { calls.push('apps'); },
        stop() { calls.push('stop'); },
    };
    return { cluster, snapshot, catalog, calls, managed, ops };
}

test('initial setup requires independent exact migration and grant approvals', async () => {
    const { ops, managed, snapshot, catalog, cluster, calls } = fixture();
    await prepareSchema(ops, managed, snapshot, structuredClone(catalog), cluster);
    assert.deepEqual(calls, ['artifact', 'migrate', 'target', 'record', 'migration', 'grant-runtime', 'target', 'grants', 'runtime']);
});

test('retry of an unapplied migration reuses the approved image but requires fresh confirmation', async () => {
    const { ops, managed, snapshot, catalog, cluster, calls } = fixture('unapplied', true);
    ops.confirm = async () => { throw new Error('cancelled'); };
    const original = managed.migrationIntent.read();
    await assert.rejects(prepareSchema(ops, managed, snapshot, structuredClone(catalog), cluster), /cancelled/);
    assert.deepEqual(calls, ['artifact']);
    assert.equal(managed.migrationIntent.read(), original);
});

test('a committed migration resumes at grant confirmation without rebuilding or rerunning migration', async () => {
    const { ops, managed, snapshot, catalog, cluster, calls } = fixture('grants-pending', true);
    await prepareSchema(ops, managed, snapshot, structuredClone(catalog), cluster);
    assert.deepEqual(calls, ['grant-runtime', 'target', 'grants', 'runtime']);
});

test('already-ready setup verifies Runtime without confirmations, builds or mutations', async () => {
    const { ops, managed, snapshot, catalog, cluster, calls } = fixture('ready', true);
    await prepareSchema(ops, managed, snapshot, structuredClone(catalog), cluster);
    assert.deepEqual(calls, ['runtime']);
});

test('target or history changes after confirmation block migration before commitment', async () => {
    for (const change of ['history', 'target']) {
        const { ops, managed, snapshot, catalog, cluster, calls } = fixture();
        ops.confirm = async () => {
            if (change === 'history') catalog.history = history;
            else snapshot.volumes.db_data = 'replacement';
        };
        const reviewed = structuredClone(snapshot);
        await assert.rejects(prepareSchema(ops, managed, reviewed, structuredClone({ ...catalog }), cluster), /changed after review/);
        assert.deepEqual(calls, ['artifact', 'target']);
    }
});

test('initial and later batches have distinct limits, and later migrations never grant privileges', async () => {
    const next = 'Followup1772654285986';
    const later = { ...artifact, manifest: [...artifact.manifest, { name: next, sha256: 'c'.repeat(64) }] };
    assert.throws(() => reviewedBatch(later, { history: null }, true), /only the reviewed initial migration/);
    assert.throws(() => reviewedBatch(later, { history: [{ name, timestamp: '1772654285999' }] }, false), /history does not match/);
    const { ops, managed, snapshot, catalog, cluster, calls } = fixture('ready', true);
    ops.artifact = () => later;
    ops.migrate = (scope) => {
        assert.equal(scope.initial, false);
        assert.deepEqual(scope.pending, [next]);
        assert.deepEqual(scope.history, [name]);
        assert.equal(scope.hasHistory, true);
        calls.push('later migration');
        catalog.history = [...history, { name: next, timestamp: '1772654285986' }];
    };
    await prepareSchema(ops, managed, snapshot, structuredClone(catalog), cluster, false);
    assert.deepEqual(calls, ['migrate', 'target', 'later migration']);
});

test('daily startup checks readiness and Runtime without asking for approval or running setup', async () => {
    const { ops, managed, calls } = fixture('ready', true);
    await managedDaily('dev', ops, managed, root);
    assert.deepEqual(calls, ['database-readiness', 'runtime', 'apps']);
    calls.length = 0;
    await managedDaily('stop', ops, managed, root);
    assert.deepEqual(calls, ['target', 'stop']);
});

test('daily startup refuses a missing or replaced volume before opening the database', async () => {
    for (const volume of [undefined, 'replacement']) {
        const { ops, managed, snapshot, calls } = fixture('ready', true);
        snapshot.volumes.db_data = volume;
        await assert.rejects(managedDaily('dev', ops, managed, root), /volume is missing or changed/);
        assert.deepEqual(calls, []);
    }
    const { ops, managed, calls } = fixture('grants-pending', true);
    await assert.rejects(managedDaily('dev', ops, managed, root), /schema is not ready/);
    assert.deepEqual(calls, ['database-readiness']);
});

function dockerFixture(t) {
    const fs = require('node:fs');
    const bin = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'doshka-readiness-test-'));
    t.after(() => fs.rmSync(bin, { recursive: true, force: true }));
    const capture = path.join(bin, 'calls');
    fs.writeFileSync(path.join(bin, 'docker'), `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
fs.appendFileSync(path.join(__dirname, 'calls'), JSON.stringify(args) + '\\n');
if (args[2] === 'image') console.log('${artifact.image}');
else if (args[2] === 'run') console.log('Database system identifier: 999999');
else if (args[2] === 'compose' && process.env.DOSHKA_LOCAL_MIGRATION_IMAGE === '${artifact.image}') console.log('Migrations applied: 1');
else process.exitCode = 99;
`, { mode: 0o700 });
    const { schemaOperations } = require('../local-initial-schema.cjs');
    const target = { context: 'fixture', endpoint: 'unix:///fixture.sock', daemon: 'fixture' };
    const adapter = schemaOperations({
        root, project: 'infrastructure', env: { PATH: bin }, target, readTarget: () => target,
    }, {
        settings: {}, record: { database: 'doshka_local', credentials: { admin: 'synthetic-secret', migration: 'synthetic-migration' } }, verify() {},
    });
    return { adapter, readCalls: () => fs.readFileSync(capture, 'utf8').trim().split('\n').map(JSON.parse) };
}

test('managed migration checks the approved image and uses Compose run without building or pulling', (t) => {
    const { adapter, readCalls } = dockerFixture(t);
    adapter.migrate({ ...artifact, pending: [name] });
    const calls = readCalls();
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0].slice(2, 5), ['image', 'inspect', artifact.image]);
    assert.deepEqual(calls[1].slice(2), [
        'compose', '--project-name', 'infrastructure', '--env-file', '/dev/null',
        '-f', 'infrastructure/docker-compose.yml',
        '-f', 'infrastructure/docker-compose.migration.yml',
        '-f', 'infrastructure/docker-compose.initial-migration.yml',
        'run', '--rm', '--no-deps', '--pull', 'never', 'migration',
    ]);
});

test('managed migration stops before Compose if the inspected image differs', (t) => {
    const { adapter, readCalls } = dockerFixture(t);
    const image = 'sha256:' + 'c'.repeat(64);
    assert.throws(() => adapter.migrate({ ...artifact, image, pending: [name] }), /approved Local image changed/);
    assert.deepEqual(readCalls().map(args => args.slice(2, 5)), [['image', 'inspect', image]]);
});

test('stopped PostgreSQL is inspected without its startup entrypoint or credentials before any start', async (t) => {
    const { adapter, readCalls } = dockerFixture(t);
    await assert.rejects(adapter.startVerifiedDatabase({ containers: {} }, '123456'), /identity changed/);
    const calls = readCalls();
    assert.deepEqual(calls.map((args) => args[2]), ['image', 'run']);
    assert.ok(calls[1].includes('type=volume,source=infrastructure_db_data,target=/data,readonly,volume-nocopy'));
    assert.match(calls[1].at(-1), /PG_VERSION.*pg_controldata/);
    assert.doesNotMatch(JSON.stringify(calls), /synthetic-secret/);
});
