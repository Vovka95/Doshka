const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { setupAction, runSchema, resetLocal, managedDaily, prepareSchema, reviewedBatch } = require('../local-initial-schema.cjs');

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
        inventory() { calls.push('inventory'); return { state: 'provisioned', cluster }; },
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

function missingDatabase() {
    const f = fixture('ready', true);
    const { project, id } = f.managed.record;
    f.pin = f.cluster + '\n2026-01-01T00:00:00Z|local|db_data|' + project + '|' + id;
    f.managed.cluster.read = () => f.pin;
    f.snapshot.volumes = { db_data: undefined, pgadmin_data: undefined, mailpit_data: undefined };
    f.snapshot.containers = {};
    f.snapshot.present = false;
    return f;
}

test('setup identifies missing PostgreSQL with or without verified auxiliary volumes and never provisions', () => {
    for (const retained of [false, true]) {
        const { ops, managed, snapshot, calls } = missingDatabase();
        if (retained) {
            snapshot.present = true;
            snapshot.volumes.pgadmin_data = 'verified-pgadmin';
            snapshot.volumes.mailpit_data = 'verified-mailpit';
        } else {
            managed.migrationIntent.read = () => undefined;
        }
        assert.equal(setupAction(ops, managed, snapshot), 'recover');
        assert.deepEqual(calls, ['target']);
    }
});

test('setup refuses inconsistent checkpoints, replacement volumes and conflicting containers', () => {
    for (const [change, reason] of [
        [f => { f.pin = undefined; }, /checkpoint/],
        [f => { f.pin = ''; }, /checkpoint/],
        [f => { f.pin = '123456\ninvalid'; }, /checkpoint/],
        [f => { f.pin += 'other'; }, /checkpoint/],
        [f => { f.managed.intent.read = () => 'other'; }, /checkpoint/],
        [f => { f.managed.migrationIntent.read = () => ''; }, /checkpoint/],
        [f => { f.managed.migrationIntent.read = () => '{}'; }, /checkpoint/],
        [f => { f.snapshot.volumes.db_data = 'replacement'; }, /identity changed/],
        ...['pgadmin', 'doshka_web_api', 'doshka_web_client', 'database'].map(service =>
            [f => { f.snapshot.containers[service] = { state: 'exited' }; }, /containers/]),
    ]) {
        const f = missingDatabase();
        change(f);
        assert.throws(() => setupAction(f.ops, f.managed, f.snapshot), reason);
        assert.deepEqual(f.calls, []);
    }
});

test('setup preserves fresh provisioning and healthy verification and rechecks the missing target', () => {
    const { ops, managed, snapshot, pin } = missingDatabase();
    ops.assertTarget = () => { throw new Error('daemon changed'); };
    assert.throws(() => setupAction(ops, managed, snapshot), /daemon changed/);
    snapshot.volumes.db_data = pin.split('\n')[1];
    assert.equal(setupAction(ops, managed, snapshot), 'verify');
    managed.cluster.read = managed.intent.read = managed.migrationIntent.read = () => undefined;
    snapshot.volumes.db_data = undefined;
    assert.equal(setupAction(ops, managed, snapshot), 'provision');
});

test('initial setup requires independent exact migration and grant approvals', async () => {
    const { ops, managed, snapshot, catalog, cluster, calls } = fixture();
    await prepareSchema(ops, managed, snapshot, structuredClone(catalog), cluster);
    assert.deepEqual(calls, ['artifact', 'migrate', 'target', 'inventory', 'record', 'migration', 'grant-runtime', 'target', 'grants', 'runtime']);
});

test('retry of an unapplied migration reuses the approved image but requires fresh confirmation', async () => {
    const { ops, managed, snapshot, catalog, cluster, calls } = fixture('unapplied', true);
    ops.confirm = async () => { throw new Error('cancelled'); };
    const original = managed.migrationIntent.read();
    await assert.rejects(prepareSchema(ops, managed, snapshot, structuredClone(catalog), cluster), /cancelled/);
    assert.deepEqual(calls, ['inventory', 'artifact']);
    assert.equal(managed.migrationIntent.read(), original);
});

test('a valid retry checks prerequisites twice and preserves the existing checkpoint', async () => {
    const { ops, managed, snapshot, catalog, cluster, calls } = fixture('unapplied', true);
    const original = managed.migrationIntent.read();
    await prepareSchema(ops, managed, snapshot, structuredClone(catalog), cluster);
    assert.deepEqual(calls, ['inventory', 'artifact', 'migrate', 'target', 'inventory', 'migration',
        'grant-runtime', 'target', 'grants', 'runtime']);
    assert.equal(managed.migrationIntent.read(), original);
});

test('an unrecognized prerequisite inventory or changed cluster blocks retry before artifact inspection', async () => {
    for (const result of [{ state: 'unknown', cluster: '123456' }, { state: 'provisioned', cluster: '999' }]) {
        const { ops, managed, snapshot, catalog, cluster, calls } = fixture('unapplied', true);
        ops.inventory = () => result;
        await assert.rejects(prepareSchema(ops, managed, snapshot, catalog, cluster), /prerequisites changed/);
        assert.deepEqual(calls, []);
    }
});

test('privilege drift during approval prevents checkpoint writes, migration and grants', async () => {
    for (const retry of [false, true]) {
        const { ops, managed, snapshot, catalog, cluster, calls } = fixture('unapplied', retry || undefined);
        const original = managed.migrationIntent.read();
        ops.confirm = async () => {
            calls.push('confirmed');
            ops.inventory = () => ({ state: 'unknown', cluster });
        };
        await assert.rejects(prepareSchema(ops, managed, snapshot, catalog, cluster), /prerequisites changed/);
        assert.deepEqual(calls, [...(retry ? ['inventory'] : []), 'artifact', 'confirmed', 'target']);
        assert.equal(managed.migrationIntent.read(), original);
    }
});

test('readiness SQL gates classification on default ACLs, private history and non-delegable column grants', () => {
    const sql = require('node:fs').readFileSync(path.join(root, 'infrastructure/postgres/local-schema-state.sql'), 'utf8')
        .replace(/\s+/g, ' ');
    assert.match(sql, /AND NOT EXISTS \(SELECT FROM pg_default_acl\)/);
    assert.match(sql, /NOT EXISTS \(SELECT FROM pg_namespace n WHERE n.nspname <> 'public' AND has_schema_privilege\(r.oid, n.oid, 'CREATE'\)/);
    assert.match(sql, /NOT has_any_column_privilege\(\(SELECT oid FROM runtime\), oid, 'REFERENCES, SELECT WITH GRANT OPTION, INSERT WITH GRANT OPTION, UPDATE WITH GRANT OPTION'\)/);
    for (const check of ['has_table_privilege', 'has_any_column_privilege']) {
        assert.ok(sql.includes(`NOT coalesce(${check}((SELECT oid FROM runtime), to_regclass('public.migrations')`));
    }
    assert.match(sql, /WHEN identity IS NOT TRUE OR history_private IS NOT TRUE THEN 'unknown'/);
});

test('unknown privilege state prevents both grant recovery and daily startup', async () => {
    const { ops, managed, snapshot, catalog, cluster, calls } = fixture('unknown', true);
    await assert.rejects(prepareSchema(ops, managed, snapshot, catalog, cluster), /privileges are unexpected/);
    await assert.rejects(managedDaily('dev', ops, managed, root), /privileges are unexpected/);
    assert.deepEqual(calls, ['database-readiness']);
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
if (['volume', 'network', 'ps'].includes(args[2])) process.exit(0);
if (args[2] === 'image' && args[3] === 'ls') console.log('infrastructure-doshka_web_api:latest\\ninfrastructure-doshka_web_client:latest');
else if (args[2] === 'compose' && args.at(-1) === 'pgadmin') process.exit(0);
else if (args[2] === 'image') console.log('${artifact.image}');
else if (args[2] === 'compose' && args.at(-1) === 'down') process.exit(0);
else if (args[2] === 'exec' && args[args.indexOf('local-provision') - 1]?.includes(' -v ON_ERROR_STOP=1 ')) console.log('reset-complete');
else if (args[2] === 'run') console.log('Database system identifier: 999999');
else if (args[2] === 'compose' && process.env.DOSHKA_LOCAL_MIGRATION_IMAGE === '${artifact.image}') console.log('Migrations applied: 1');
else process.exitCode = 99;
`, { mode: 0o700 });
    const { schemaOperations } = require('../local-initial-schema.cjs');
    const target = { context: 'fixture', endpoint: 'unix:///fixture.sock', daemon: 'fixture' };
    const adapter = schemaOperations({
        root, project: 'infrastructure', env: { PATH: bin }, target, readTarget: () => target,
    }, {
        settings: { DATABASE_USERNAME: 'fixture_admin' }, record: { database: 'doshka_local', credentials: { admin: 'synthetic-secret', migration: 'synthetic-migration' } }, verify() {},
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
    assert.deepEqual(calls[0].slice(2, 5), ['image', 'inspect', 'postgres:16']);
    assert.deepEqual(calls[1].slice(2, -1), [
        'run', '--rm', '--pull', 'never', '--network', 'none', '--user', 'postgres', '-e', 'LC_ALL=C',
        '--mount', 'type=volume,source=infrastructure_db_data,target=/data,readonly,volume-nocopy',
        '--entrypoint', 'sh', artifact.image, '-ec',
    ]);
    assert.ok(calls[1].includes('type=volume,source=infrastructure_db_data,target=/data,readonly,volume-nocopy'));
    assert.match(calls[1].at(-1), /PG_VERSION.*pg_controldata/);
    assert.doesNotMatch(JSON.stringify(calls), /synthetic-secret/);
});

test('managed shutdown includes Mailpit and preserves named volumes', (t) => {
    const { adapter, readCalls } = dockerFixture(t);
    adapter.stop();
    assert.deepEqual(readCalls()[0].slice(-5), [
        '-f', 'infrastructure/docker-compose.yml',
        '-f', 'infrastructure/docker-compose.managed.yml', 'down',
    ]);
});

test('failed Mailpit readiness prevents application startup', (t) => {
    const { adapter, readCalls } = dockerFixture(t);
    // The stub accepts pgAdmin startup but rejects the inbox readiness command.
    assert.throws(() => adapter.startApps(adapter.resources(), {}), /Local Compose operation failed/);
    const commands = readCalls().filter((args) => args[2] === 'compose');
    assert.deepEqual(commands.map((args) => args.at(-1)), ['pgadmin', 'mailpit']);
    assert.ok(commands[1].includes('infrastructure/docker-compose.managed.yml'));
    assert.deepEqual(commands[1].slice(-6), ['--pull', 'missing', '--wait', '--wait-timeout', '60', 'mailpit']);
});

function resetFixture() {
    const f = fixture('ready', true);
    f.catalog.initialObjectsOnly = true;
    f.snapshot.containers.database.state = 'running';
    f.ops.auth = () => f.calls.push('auth');
    f.ops.reset = (snapshot, state) => {
        assert.deepEqual(snapshot, f.snapshot);
        assert.deepEqual(state, f.catalog);
        f.calls.push('truncate');
    };
    f.run = () => resetLocal(f.ops, f.managed, root);
    return f;
}

test('reset requires fresh approval before database startup and rechecks both logins on each reset', async () => {
    const f = resetFixture();
    delete f.snapshot.containers.database;
    f.ops.startVerifiedDatabase = (snapshot, cluster) => {
        assert.equal(cluster, f.cluster);
        f.calls.push('database-readiness');
        f.snapshot.containers.database = { state: 'running', address: '172.20.0.2' };
        return structuredClone(f.catalog);
    };
    for (let i = 0; i < 2; i++) {
        assert.equal(await f.run(), 0);
        assert.deepEqual(f.calls.splice(0).filter((call) => call !== 'target'),
            ['reset', 'database-readiness', 'auth', 'truncate', 'auth']);
    }
});

test('cancelled or interrupted approval and target changes cannot start a database or delete records', async () => {
    for (const change of ['cancel', 'interrupt', 'volume', 'receipt', 'app', 'daemon']) {
        const f = resetFixture();
        delete f.snapshot.containers.database;
        f.managed.record.credentials = { admin: 'secret-canary' };
        f.ops.confirm = async (kind, scope) => {
            assert.equal(kind, 'reset');
            assert.deepEqual(scope.permanentlyDelete, [
                'All users and registrations',
                'All database-backed authentication and verification tokens',
                'All database-backed sessions',
            ]);
            assert.match(scope.accessTokens, /stateless access JWTs may remain valid until expiration/);
            assert.doesNotMatch(JSON.stringify(scope), /secret-canary/);
            if (change === 'cancel' || change === 'interrupt') throw new Error(change);
            if (change === 'volume') f.snapshot.volumes.db_data = 'replacement';
            if (change === 'receipt') f.managed.migrationIntent.read = () => undefined;
            if (change === 'app') f.snapshot.containers.doshka_web_api = { state: 'running' };
            if (change === 'daemon') f.ops.assertTarget = () => { throw new Error('target changed'); };
        };
        await assert.rejects(f.run(), /cancel|interrupt|changed/);
        assert.ok(f.calls.every((call) => call === 'target'));
    }
});

test('reset rejects incomplete installations, application activity, schema drift and invalid logins', async () => {
    for (const [change, reason] of [
        [(f) => { delete f.snapshot.volumes.pgadmin_data; }, /incomplete/],
        [(f) => { f.snapshot.volumes.db_data = 'replacement'; }, /volume is missing/],
        [(f) => { f.snapshot.containers.doshka_web_client = { state: 'running' }; }, /docker:stop/],
        [(f) => { f.catalog.state = 'grants-pending'; }, /docker:setup/],
        [(f) => { f.catalog.cluster = 'different'; }, /identity/],
        [(f) => { f.catalog.state = 'unknown'; }, /privileges/],
        [(f) => { f.catalog.initialObjectsOnly = false; }, /reset scope/],
        [(f) => { f.catalog.history = [...history, { name: 'Unexpected' }]; }, /migration:run/],
        [(f) => { f.ops.auth = () => { throw new Error('invalid login'); }; }, /invalid login/],
    ]) {
        const f = resetFixture();
        change(f);
        await assert.rejects(f.run(), reason);
        assert.ok(!f.calls.some((call) => ['truncate', 'migration', 'grants', 'apps', 'stop'].includes(call)));
    }
});

test('reset distinguishes uncertain execution from failed verification after commit', async () => {
    const uncertain = resetFixture();
    uncertain.ops.reset = () => { throw new Error('secret-canary'); };
    await assert.rejects(uncertain.run(), (error) => {
        assert.doesNotMatch(error.message, /secret-canary/);
        return /may have committed/.test(error.message);
    });
    const committed = resetFixture();
    committed.ops.schema = () => ({ ...committed.catalog, started: 'changed' });
    await assert.rejects(committed.run(), /committed but verification failed/);
    assert.equal(committed.calls.filter((call) => call === 'truncate').length, 1);
});

test('reset sends a bounded, locked transaction to the pinned container using the protected admin connection', (t) => {
    const { adapter, readCalls } = dockerFixture(t);
    const f = resetFixture();
    f.snapshot.containers.database.id = 'fixture-db';
    adapter.reset(f.snapshot, f.catalog);
    const [args] = readCalls();
    assert.deepEqual(args.slice(2, 5), ['exec', '-i', 'fixture-db']);
    assert.equal(args[args.indexOf('-U') + 1], 'fixture_admin');
    assert.ok(args.includes('approved_state=' + JSON.stringify(f.catalog)));
    assert.doesNotMatch(JSON.stringify(args), /synthetic-secret/);
    const sql = args[args.indexOf('local-provision') + 1];
    assert.match(sql, /BEGIN;.*lock_timeout.*statement_timeout.*pg_try_advisory_xact_lock.*LOCK TABLE.*ACCESS EXCLUSIVE.*pg_control_system.*approved_state.*pg_trigger.*TRUNCATE TABLE.*IF EXISTS.*RAISE EXCEPTION.*COMMIT;.*reset-complete/s);
    assert.deepEqual(sql.match(/TRUNCATE TABLE [^;]+;/g),
        ['TRUNCATE TABLE ONLY public."user", ONLY public.user_token, ONLY public.auth_session RESTRICT;']);
    assert.doesNotMatch(sql, /CASCADE|DROP |DELETE FROM|RESTART IDENTITY/i);
});

for (const operation of ['reset', 'recover']) {
    test(`interactive ${operation} accepts only the exact scoped phrase and rejects EOF and interruption`, () => {
        const { spawnSync } = require('node:child_process');
        const scope = { database: 'doshka_local', cluster: '123456' };
        const hash = require('node:crypto').createHash('sha256').update(JSON.stringify(scope)).digest('hex').slice(0, 16);
        const script = `
            Object.defineProperty(process.stdin, 'isTTY', { value: true });
            Object.defineProperty(process.stderr, 'isTTY', { value: true });
            const { schemaOperations } = require('./infrastructure/local-initial-schema.cjs');
            const ops = schemaOperations({ root: process.cwd(), env: {} }, { settings: {}, record: {} });
            ops.confirm('${operation}', ${JSON.stringify(scope)}).then(() => console.log('accepted'), (error) => {
                console.error(error.message);
                process.exitCode = 1;
            });
        `;
        for (const input of ['yes\n', `${operation} 0000000000000000\n`, '', '\x03', `${operation} ${hash}\n`]) {
            const result = spawnSync(process.execPath, ['-e', script], {
                cwd: root, env: {}, input, timeout: 5000, encoding: 'utf8',
            });
            assert.ok(result.stderr.includes(`Type "${operation} ${hash}"`));
            if (input === `${operation} ${hash}\n`) {
                assert.equal(result.status, 0, result.stderr);
                assert.equal(result.stdout.trim(), 'accepted');
            } else {
                assert.equal(result.status, 1, result.stderr);
                assert.match(result.stderr, new RegExp(`Local ${operation} cancelled`));
            }
        }
    });
}

function recoveryFixture(retained = false) {
    const f = fixture();
    const { managed, snapshot, ops, calls, cluster } = f;
    const { project, id } = managed.record;
    const old = '999\n2026-01-01T00:00:00Z|local|db_data|' + project + '|' + id;
    const replacement = '2026-02-01T00:00:00Z|local|db_data|' + project + '|' + id;
    let pin = old;
    let intent = id;
    let pending;
    let state = 'fresh';
    let label;
    snapshot.volumes = { db_data: undefined, pgadmin_data: retained ? 'pg' : undefined, mailpit_data: retained ? 'mail' : undefined };
    snapshot.present = retained;
    snapshot.containers = {};
    managed.settings = { DATABASE_USERNAME: 'admin' };
    managed.cluster = { read: () => pin, write(value) { assert.equal(pin, undefined); pin = value; } };
    managed.intent = { read: () => intent, write(value) { assert.equal(intent, undefined); intent = value; } };
    managed.recovery = {
        pending: () => pending,
        snapshot: () => ({ 'cluster-id': old, 'provision-intent': id }),
        archive(checkpoints, pgAdminVolume) {
            calls.push('archive');
            pending = { id: 'unique', checkpoints, pgAdminVolume };
            pin = intent = undefined;
            return pending;
        },
        resume(saved) { assert.equal(saved, pending); calls.push('resume'); },
        finish(saved) { assert.equal(saved, pending); calls.push('finish'); pending = undefined; },
    };
    Object.assign(ops, {
        confirm(kind, scope) {
            calls.push(kind);
            if (kind === 'recover') {
                assert.equal(scope.previousCluster, '999');
                assert.equal(scope.installation, id);
                assert.equal(scope.replacement, project + '_db_data');
                assert.match(scope.operations.join(' '), /Archive.*restricted roles/);
            } else assert.equal(scope.cluster, cluster);
        },
        prepareImages() { calls.push('images'); },
        createReplacement(value, volume) {
            if (volume === 'pgadmin_data') {
                calls.push('pg-volume');
                assert.equal(snapshot.volumes.pgadmin_data, undefined);
                assert.equal(value, pending.id);
                snapshot.volumes.pgadmin_data = 'new-pg';
                return;
            }
            calls.push('volume');
            label = value;
            snapshot.volumes.db_data = replacement;
            snapshot.present = true;
        },
        verifyReplacement(value, identity, volume) {
            if (volume === 'pgadmin_data') {
                if (identity !== (value ? 'new-pg' : 'pg') || (value && value !== pending.id)) throw Error('unexpected pgAdmin volume');
                return;
            }
            if (value !== label || identity !== replacement) throw Error('unexpected replacement');
        },
        ensure(service, existing, admin, createOnly) {
            if (service === 'pgadmin') {
                assert.equal(createOnly, true);
                calls.push('bind-pg');
                snapshot.containers.pgadmin = { state: 'created', id: 'bound-pg' };
                return;
            }
            calls.push(createOnly ? 'bind' : service);
            if (service === 'database' && !createOnly) assert.equal(existing.state, 'created');
            snapshot.containers[service] = { state: createOnly ? 'created' : 'running', address: '172.20.0.2' };
        },
        withPgAdminVolume(bind) { calls.push('reserve'); bind(); },
        deliverPgAdminFiles(container, admin) {
            assert.equal(container, 'bound-pg');
            assert.equal(admin, 'admin');
            calls.push('deliver-pg');
        },
        startPgAdmin(container) {
            assert.equal(container, 'bound-pg');
            calls.push('pgadmin');
            snapshot.containers.pgadmin.state = 'running';
        },
        inventory() { calls.push('inventory'); return { state, cluster, admin: 'admin' }; },
        apply() { calls.push('roles'); state = 'provisioned'; },
        auth() { calls.push('auth'); },
        ready() { calls.push('ready'); },
    });
    f.setup = () => runSchema('setup', ops, managed, root);
    return f;
}

test('recovery combines provisioning approval, then verifies migration, grants, repeated setup and dev', async () => {
    for (const retained of [false, true]) {
        const f = recoveryFixture(retained);
        await f.setup();
        assert.deepEqual(f.calls.filter(call => call !== 'target'), [
            'recover', 'images', 'archive', 'volume', ...(retained ? [] : ['pg-volume']), 'bind', 'database',
            'inventory', 'roles', 'inventory', 'auth', 'reserve', 'bind-pg', 'deliver-pg', 'pgadmin', 'ready',
            'database-readiness', 'artifact', 'migrate', 'inventory', 'record', 'migration', 'grant-runtime', 'grants', 'runtime', 'finish',
        ]);
        if (retained) {
            assert.equal(f.snapshot.volumes.pgadmin_data, 'pg');
            assert.equal(f.snapshot.volumes.mailpit_data, 'mail');
        }
        f.calls.length = 0;
        await f.setup();
        await runSchema('dev', f.ops, f.managed, root);
        assert.deepEqual(f.calls, ['database-readiness', 'runtime', 'database-readiness', 'runtime', 'apps']);
    }
});

test('cancellation or resource changes during approval stop before image preparation and archival', async () => {
    for (const cancel of [true, false]) {
        const f = recoveryFixture();
        f.ops.confirm = () => {
            if (cancel) throw Error('cancelled');
            f.snapshot.volumes.db_data = 'competing volume';
        };
        await assert.rejects(f.setup(), /cancelled|target changed/);
        assert.ok(f.calls.every(call => call === 'target'));
        assert.equal(f.managed.recovery.pending(), undefined);
    }
});

test('recovery resumes after archival or volume creation and refuses unexpected replacement', async () => {
    for (const point of ['createReplacement', 'ensure', 'foreign']) {
        const f = recoveryFixture();
        const key = point === 'foreign' ? 'createReplacement' : point;
        const original = f.ops[key];
        f.ops[key] = () => { throw Error('interrupted'); };
        await assert.rejects(f.setup(), /interrupted/);
        await assert.rejects(runSchema('dev', f.ops, f.managed, root), /pending/);
        f.ops[key] = original;
        if (point === 'foreign') {
            f.snapshot.volumes.db_data = 'foreign';
            await assert.rejects(f.setup(), /unexpected replacement/);
            assert.ok(!f.calls.includes('database'));
        } else {
            await f.setup();
            assert.equal(f.calls.filter(c => c === 'archive').length, 1);
            assert.equal(f.calls.filter(c => c === 'recover').length, 2);
            assert.equal(f.calls.at(-1), 'finish');
        }
    }
});

test('a racing volume or changed label after binding prevents database startup', async () => {
    for (const point of ['createReplacement', 'ensure']) {
        const f = recoveryFixture();
        const original = f.ops[point];
        f.ops[point] = (...args) => {
            original(...args);
            f.ops.verifyReplacement = () => { throw Error('unexpected replacement'); };
        };
        await assert.rejects(f.setup(), /unexpected replacement/);
        assert.ok(!f.calls.includes('database') && !f.calls.includes('roles'));
    }
});

test('interrupted migration or grant approval resumes on the pinned replacement only', async () => {
    for (const phase of ['migrate', 'grant-runtime']) {
        const f = recoveryFixture();
        const confirm = f.ops.confirm;
        f.ops.confirm = (kind, scope) => {
            if (kind === phase) throw Error('declined');
            confirm(kind, scope);
        };
        await assert.rejects(f.setup(), /declined/);
        assert.ok(f.managed.recovery.pending());
        f.ops.confirm = confirm;
        await f.setup();
        for (const call of ['archive', 'volume', 'roles', 'migration', 'grants', 'finish']) {
            assert.equal(f.calls.filter(c => c === call).length, 1, call);
        }
    }
});

test('recovery rejects unexpected pgAdmin storage during database binding before startup', async () => {
    for (const retained of [false, true]) {
        const f = recoveryFixture(retained);
        const ensure = f.ops.ensure;
        f.ops.ensure = (...args) => {
            ensure(...args);
            if (args[0] === 'database' && args[3]) f.snapshot.volumes.pgadmin_data = 'unexpected';
        };
        await assert.rejects(f.setup(), /resources changed|pgAdmin/i);
        assert.ok(!f.calls.includes('database') && !f.calls.includes('pgadmin'));
    }
});

test('a pinned recovery retry rejects changed pgAdmin storage before any service start', async () => {
    for (const retained of [false, true]) {
        const f = recoveryFixture(retained);
        f.ops.apply = () => { throw Error('interrupted'); };
        await assert.rejects(f.setup(), /interrupted/);
        f.snapshot.volumes.pgadmin_data = 'unexpected';
        f.calls.length = 0;
        await assert.rejects(f.setup(), /pgAdmin/);
        assert.ok(!f.calls.includes('database-readiness') && !f.calls.includes('pgadmin'));
    }
});

test('recovery refuses unverified pgAdmin storage before approval or after a creation race', async () => {
    for (const retained of [true, false]) {
        const f = recoveryFixture(retained);
        const verify = f.ops.verifyReplacement;
        f.ops.verifyReplacement = (id, identity, volume) => {
            if (volume === 'pgadmin_data') throw Error('unsafe pgAdmin options or label');
            verify(id, identity, volume);
        };
        await assert.rejects(f.setup(), /unsafe pgAdmin/);
        assert.ok(!f.calls.includes(retained ? 'recover' : 'bind'));
        assert.ok(!f.calls.includes('pgadmin'));
    }
});

test('recovery checks pgAdmin after reservation and again before starting its exact container', async () => {
    for (const point of ['reserve', 'bind-pg']) {
        const f = recoveryFixture();
        f.ops.withPgAdminVolume = bind => {
            if (point === 'reserve') f.snapshot.volumes.pgadmin_data = 'foreign';
            bind();
            f.snapshot.volumes.pgadmin_data = 'foreign';
        };
        await assert.rejects(f.setup(), /pgAdmin volume changed/);
        assert.equal(f.calls.includes('bind-pg'), point === 'bind-pg');
        assert.ok(!f.calls.includes('pgadmin') && !f.calls.includes('finish'));
    }
});

test('pgAdmin delivery rejects failure, changed storage and substitution before or after exact-ID start', async () => {
    for (const point of ['failure', 'storage', 'container', 'started', 'readiness']) {
        const f = recoveryFixture(true);
        f.ops.deliverPgAdminFiles = () => {
            if (point === 'failure') throw Error('delivery failed');
            if (point === 'storage') f.snapshot.volumes.pgadmin_data = 'foreign';
            if (point === 'container') f.snapshot.containers.pgadmin.id = 'foreign';
        };
        if (point === 'started') {
            f.ops.startPgAdmin = () => {
                f.calls.push('pgadmin');
                f.snapshot.containers.pgadmin = { id: 'foreign', state: 'running' };
            };
        }
        if (point === 'readiness') f.ops.ready = () => { f.snapshot.containers.pgadmin.id = 'foreign'; };
        await assert.rejects(f.setup(), /delivery failed|pgAdmin volume changed|changed during pgAdmin|container changed or stopped/);
        assert.equal(f.calls.includes('pgadmin'), point === 'started' || point === 'readiness');
        assert.ok(!f.calls.some(call => ['ready', 'migrate', 'migration', 'grants', 'finish'].includes(call)));
        assert.ok(f.managed.recovery.pending());
    }
});

test('recovery redelivers files to a stopped pgAdmin container without rebinding or replacing retained storage', async () => {
    const f = recoveryFixture(true);
    const start = f.ops.startPgAdmin;
    f.ops.startPgAdmin = () => {
        f.snapshot.containers.pgadmin.state = 'exited';
        throw Error('interrupted');
    };
    await assert.rejects(f.setup(), /interrupted/);
    f.ops.startPgAdmin = start;
    f.ops.approve = async () => f.calls.push('approve');
    const deliver = f.ops.deliverPgAdminFiles;
    f.ops.deliverPgAdminFiles = () => { throw Error('pgAdmin startup configuration differs'); };
    await assert.rejects(f.setup(), /pgAdmin startup configuration differs/);
    assert.ok(f.managed.recovery.pending());
    assert.ok(!f.calls.some(call => ['pgadmin', 'ready', 'migrate', 'migration', 'grant-runtime', 'grants', 'finish'].includes(call)));
    f.ops.deliverPgAdminFiles = deliver;
    await f.setup();
    assert.equal(f.calls.filter(call => call === 'deliver-pg').length, 2);
    assert.equal(f.calls.filter(call => call === 'bind-pg').length, 1);
    assert.equal(f.snapshot.volumes.pgadmin_data, 'pg');
    assert.equal(f.snapshot.volumes.mailpit_data, 'mail');
    assert.equal(f.calls.at(-1), 'finish');
});

test('pgAdmin preparation resumes before volume creation and after binding without replacing storage', async () => {
    for (const point of ['createReplacement', 'startPgAdmin']) {
        const f = recoveryFixture();
        const original = f.ops[point];
        f.ops[point] = (...args) => {
            if (point === 'startPgAdmin' || args[1] === 'pgadmin_data') throw Error('interrupted');
            original(...args);
        };
        await assert.rejects(f.setup(), /interrupted/);
        f.ops[point] = original;
        f.ops.approve = async () => f.calls.push('approve');
        await f.setup();
        for (const event of ['archive', 'pg-volume', 'bind-pg', 'pgadmin', 'finish']) {
            assert.equal(f.calls.filter(call => call === event).length, 1, event);
        }
    }
});

test('changed pgAdmin driver options during approval prevent archival even if labels match', async () => {
    const f = recoveryFixture(true);
    const confirm = f.ops.confirm;
    f.ops.confirm = (...args) => {
        confirm(...args);
        f.ops.verifyReplacement = () => { throw Error('unsafe pgAdmin options'); };
    };
    await assert.rejects(f.setup(), /unsafe pgAdmin/);
    assert.ok(!f.calls.includes('images') && !f.calls.includes('archive'));
});
