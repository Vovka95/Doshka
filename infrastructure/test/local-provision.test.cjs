const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { dockerProvisioning, pgAdminPreset, provision } = require('../local-provision.cjs');

const record = {
    id: 'fixture-installation',
    database: 'doshka_local',
    project: 'infrastructure',
    credentials: {
        admin: 'synthetic-admin-password',
        runtime: 'synthetic-runtime-password',
        migration: 'synthetic-migration-password',
        pgadmin: 'synthetic-pgadmin-password',
    },
};
const settings = {
    DATABASE_USERNAME: 'fixture_admin',
    DATABASE_NAME: 'doshka_local',
    DATABASE_PORT: '5432',
    PGADMIN_PORT: '5050',
    PORT: '4000',
    FRONTEND_PORT: '5173',
    PGADMIN_EMAIL: 'pgadmin@example.com',
};
const target = { context: 'fixture', endpoint: 'unix:///fixture/docker.sock', daemon: 'fixture-daemon' };
const dbc = { id: 'database-container', state: 'running', address: '172.20.0.2' };
const pgc = { id: 'pgadmin-container', state: 'running', address: '172.20.0.3' };

function fixture({ state = 'fresh', withDatabase = false, withPgAdmin = false, pinned = undefined } = {}) {
    const calls = [];
    let intentValue = withDatabase || withPgAdmin ? record.id : undefined;
    let checkpoint = pinned === undefined ? undefined : pinned + '\n' + 'verified-volume';
    const checkpointStore = (name, read, update) => ({
        read,
        write(value) {
            calls.push(name);
            assert.equal(read(), undefined);
            update(value);
        },
    });
    const resources = {
        containers: { ...(withDatabase && { database: dbc }), ...(withPgAdmin && { pgadmin: pgc }) },
        volumes: { db_data: withDatabase ? 'verified-volume' : undefined },
        present: withDatabase || withPgAdmin,
    };
    const managed = {
        record,
        settings,
        intent: checkpointStore('intent', () => intentValue, (value) => { intentValue = value; }),
        cluster: checkpointStore('pin', () => checkpoint, (value) => { checkpoint = value; }),
    };
    const catalog = { cluster: '123456', admin: settings.DATABASE_USERNAME, state };
    const ops = {
        target,
        resources: () => structuredClone(resources),
        approve: async () => { calls.push('approve'); },
        assertTarget: () => { calls.push('revalidate'); },
        ensure(service) {
            calls.push(service);
            resources.present = true;
            if (service === 'database') {
                resources.volumes.db_data = 'verified-volume';
                resources.containers.database = dbc;
            } else {
                resources.volumes.pgadmin_data = 'verified-pgadmin-volume';
                resources.containers.pgadmin = pgc;
            }
        },
        inventory: async () => ({ ...catalog }),
        apply() { calls.push('apply'); catalog.state = 'provisioned'; },
        auth: async () => { calls.push('auth'); },
        ready: async () => { calls.push('ready'); },
    };
    return { calls, ops, managed, catalog, resources };
}

test('fresh provisioning confirms and revalidates before initialization and each privileged phase', async () => {
    const { calls, ops, managed } = fixture();
    await provision(ops, managed);
    assert.deepEqual(calls, [
        'approve', 'revalidate', 'intent', 'database', 'pin', 'revalidate', 'apply',
        'auth', 'revalidate', 'pgadmin', 'ready',
    ]);
    assert.equal(managed.cluster.read(), '123456\nverified-volume');
});

function stoppedFixture() {
    const local = fixture({ withDatabase: true, pinned: '123456', state: 'provisioned' });
    local.resources.containers.database = { ...dbc, state: 'exited' };
    return local;
}

// Exercise the actual probe shell with only synthetic version and control files.
function controlFixture(t) {
    const bin = fs.mkdtempSync(path.join(tmpdir(), 'doshka-control-'));
    t.after(() => fs.rmSync(bin, { recursive: true, force: true }));
    const write = (name, value) => fs.writeFileSync(path.join(bin, name), value, { mode: 0o700 });
    write('docker', `#!/bin/sh
case "$3" in
    image) echo 'sha256:${'a'.repeat(64)}' ;;
    run)
        for arg do :; done
        exec /bin/sh -ec "$arg" ;;
    *) exit 99 ;;
esac
`);
    write('cat', '#!/bin/sh\n[ "$1" = /data/PG_VERSION ] && /bin/cat "$PATH/version"\n');
    write('pg_controldata', '#!/bin/sh\n[ "$1" = /data ] && /bin/cat "$PATH/control"\n');
    const adapter = dockerProvisioning({
        root: path.resolve(__dirname, '../..'), project: record.project,
        env: { PATH: bin }, target, readTarget: () => target,
    }, { record, settings, verify() {} });
    return { write, inspectCluster: adapter.inspectCluster };
}

test('pinned provisioning blocks empty, incompatible and damaged data before startup', async (t) => {
    const { write, inspectCluster } = controlFixture(t);
    async function blocked(error) {
        const { ops, managed, calls } = stoppedFixture();
        ops.inspectCluster = inspectCluster;
        await assert.rejects(provision(ops, managed), error);
        assert.deepEqual(calls, ['approve', 'revalidate', 'revalidate']);
        assert.equal(managed.cluster.read(), '123456\nverified-volume');
    }
    await blocked(/could not be verified/);
    write('version', '16');
    await blocked(/could not be verified/);
    write('version', '15');
    write('control', 'Database system identifier: 123456');
    await blocked(/could not be verified/);
    write('version', '16');
    for (const output of ['invalid', 'Database system identifier: 999999',
        'pg_controldata: warning: invalid checksum\nDatabase system identifier: 123456']) {
        write('control', output);
        await blocked(/identity changed/);
    }
});

test('a verified pinned cluster starts only after inspection and a second resource check', async (t) => {
    const { write, inspectCluster } = controlFixture(t);
    write('version', '16\n');
    write('control', 'Database system identifier: 123456\n');
    for (const existing of [true, false]) {
        const { ops, managed, calls, resources } = stoppedFixture();
        if (!existing) delete resources.containers.database;
        ops.inspectCluster = (cluster) => {
            calls.push('inspect');
            inspectCluster(cluster);
        };
        await provision(ops, managed);
        assert.deepEqual(calls, ['approve', 'revalidate', 'revalidate', 'inspect', 'revalidate',
            'database', 'auth', 'revalidate', 'pgadmin', 'ready']);
    }
});

test('a replaced volume or changed daemon during inspection prevents pinned startup', async () => {
    for (const change of ['volume', 'daemon']) {
        const { ops, managed, resources, calls } = stoppedFixture();
        ops.inspectCluster = () => {
            if (change === 'volume') resources.volumes.db_data = 'replacement';
            else ops.assertTarget = () => { throw new Error('daemon changed'); };
        };
        await assert.rejects(provision(ops, managed), /resources changed|daemon changed/);
        assert.ok(calls.every(call => ['approve', 'revalidate'].includes(call)));
    }
});

test('an unknown catalog after first startup stops before pinning or applying privileges', async () => {
    const { calls, ops, managed } = fixture({ state: 'unknown' });
    await assert.rejects(provision(ops, managed), /identity or catalog state is unexpected/);
    assert.deepEqual(calls, ['approve', 'revalidate', 'intent', 'database']);
});

test('refusal or resource changes after confirmation prevent every write and service start', async () => {
    const denied = fixture();
    denied.ops.approve = async () => { throw new Error('cancelled'); };
    await assert.rejects(provision(denied.ops, denied.managed), /cancelled/);
    assert.deepEqual(denied.calls, []);

    const changed = fixture();
    changed.ops.approve = async () => { changed.resources.present = true; };
    await assert.rejects(provision(changed.ops, changed.managed), /changed after confirmation/);
    assert.deepEqual(changed.calls, ['revalidate']);

    const daemon = fixture();
    daemon.ops.assertTarget = () => { throw new Error('daemon changed'); };
    await assert.rejects(provision(daemon.ops, daemon.managed), /daemon changed/);
    assert.deepEqual(daemon.calls, ['approve']);

    const catalog = fixture({ withDatabase: true, pinned: '123456' });
    catalog.ops.approve = async () => { catalog.catalog.state = 'provisioned'; };
    await assert.rejects(provision(catalog.ops, catalog.managed), /PostgreSQL changed after confirmation/);
    assert.deepEqual(catalog.calls, ['revalidate']);
});

test('a recognized cluster resumes after role commit without resetting credentials or reapplying grants', async () => {
    const resume = fixture({ state: 'provisioned', withDatabase: true, pinned: '123456' });
    await provision(resume.ops, resume.managed);
    assert.deepEqual(resume.calls, ['auth', 'approve', 'revalidate', 'auth', 'revalidate', 'pgadmin', 'ready']);

    const repeat = fixture({ state: 'provisioned', withDatabase: true, withPgAdmin: true, pinned: '123456' });
    await provision(repeat.ops, repeat.managed);
    assert.deepEqual(repeat.calls, ['auth', 'ready']);

    const interrupted = fixture({ withDatabase: true, pinned: '123456' });
    await provision(interrupted.ops, interrupted.managed);
    assert.equal(interrupted.calls.filter((step) => step === 'apply').length, 1);
    assert.ok(!interrupted.calls.includes('pin'));
});

test('unknown catalogs, wrong clusters and replacement volumes stop without repair', async () => {
    for (const options of [{ state: 'unknown', pinned: '123456' }, { pinned: '999999' }, { state: 'provisioned' }]) {
        const { calls, ops, managed } = fixture({ withDatabase: true, ...options });
        await assert.rejects(provision(ops, managed), /identity or catalog state is unexpected/);
        assert.deepEqual(calls, []);
    }
    const replacement = fixture({ withDatabase: true, pinned: '123456' });
    replacement.resources.volumes.db_data = 'replacement-volume';
    await assert.rejects(provision(replacement.ops, replacement.managed), /resources could not be verified/);
    assert.deepEqual(replacement.calls, []);

    const unknown = fixture();
    unknown.resources.present = true;
    await assert.rejects(provision(unknown.ops, unknown.managed), /resources could not be verified/);
    assert.deepEqual(unknown.calls, []);
});

test('authentication failure on a resumed cluster stops before mutation or pgAdmin startup', async () => {
    const resume = fixture({ state: 'provisioned', withDatabase: true, pinned: '123456' });
    resume.ops.auth = async () => { throw new Error('Runtime login rejected'); };
    await assert.rejects(provision(resume.ops, resume.managed), /Runtime login rejected/);
    assert.deepEqual(resume.calls, []);
});

test('pgAdmin preset uses the verified username and contains no credential fields', () => {
    const preset = JSON.parse(pgAdminPreset('fixture_custom_admin', 'doshka_local'));
    assert.deepEqual(preset.Servers[1], {
        Name: 'doshka_db', Group: 'Servers', Host: 'database', Port: 5432,
        MaintenanceDB: 'doshka_local', Username: 'fixture_custom_admin', SSLMode: 'disable',
    });
});

test('Docker commands keep plaintext out of arguments, SQL, inspection and surfaced child errors', (t) => {
    const bin = fs.mkdtempSync(path.join(tmpdir(), 'doshka-provision-test-'));
    t.after(() => fs.rmSync(bin, { recursive: true, force: true }));
    const capture = path.join(bin, 'calls');
    fs.writeFileSync(path.join(bin, 'docker'), `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
fs.appendFileSync(path.join(__dirname, 'calls'), JSON.stringify({
    args, inputs: fs.readFileSync(0, 'utf8'),
    bindings: Object.fromEntries(Object.entries(process.env).filter(([key]) => key.startsWith('DOSHKA_'))),
}) + '\\n');
if (args[2] === 'volume' && args[3] === 'inspect' && args.at(-1).includes('com.doshka.local.recovery')) {
    console.log('verified-volume|recovery-id|0');
}
if (args[2] === 'exec') {
    console.error('synthetic-admin-password synthetic-runtime-password');
    process.exitCode = 1;
}
`, { mode: 0o700 });
    const adapter = dockerProvisioning({
        root: path.resolve(__dirname, '../..'), project: 'infrastructure',
        env: { PATH: bin }, target, readTarget: () => target,
    }, { settings, record, verify() {} });
    adapter.ensure('database', undefined, settings.DATABASE_USERNAME);
    adapter.ensure('pgadmin', undefined, 'fixture_custom_admin');
    assert.throws(() => adapter.apply({ containers: { database: dbc } }, {
        cluster: '123456', admin: settings.DATABASE_USERNAME,
    }), /^Error: A Local PostgreSQL check failed\. Verify the target, credentials, and catalog state before retrying\.$/);

    adapter.createReplacement('recovery-id');
    adapter.verifyReplacement('recovery-id', 'verified-volume');
    assert.throws(() => adapter.verifyReplacement('foreign', 'verified-volume'), /Unexpected PostgreSQL/);
    adapter.ensure('database', undefined, undefined, true);
    const [database, pgadmin, provisioning, volume, inspect, foreign, bind] = fs.readFileSync(capture, 'utf8').trim().split('\n').map(JSON.parse);
    for (const call of [database, pgadmin, provisioning, volume, inspect, foreign, bind]) {
        assert.ok(Object.values(record.credentials).every((value) => !JSON.stringify(call.args).includes(value)));
        assert.deepEqual(call.args.slice(0, 2), ['--host', target.endpoint]);
    }
    assert.deepEqual(volume.args.slice(2), ['volume', 'create', '--driver', 'local',
        '--label', 'com.docker.compose.project=infrastructure', '--label', 'com.docker.compose.volume=db_data',
        '--label', 'com.doshka.local.installation=fixture-installation',
        '--label', 'com.doshka.local.recovery=recovery-id', 'infrastructure_db_data']);
    for (const call of [volume, inspect, foreign]) assert.deepEqual(call.bindings, {});
    assert.deepEqual(bind.args.slice(-6), ['create', '--no-recreate', '--no-build', '--pull', 'never', 'database']);
    assert.deepEqual(Object.keys(bind.bindings), ['DOSHKA_DB_ADMIN_SECRET']);
    assert.equal(database.args.at(-1), 'database');
    assert.equal(pgadmin.args.at(-1), 'pgadmin');
    assert.ok(database.args.includes('--no-build') && database.args.includes('never'));
    assert.deepEqual(Object.keys(database.bindings), ['DOSHKA_DB_ADMIN_SECRET']);
    assert.deepEqual(Object.keys(pgadmin.bindings), ['DOSHKA_PGADMIN_SECRET', 'DOSHKA_PGADMIN_PRESET']);
    assert.deepEqual(provisioning.bindings, {});
    assert.match(provisioning.args.join('\n'), /\\password doshka_runtime/);
    assert.match(provisioning.args.join('\n'), /\\password doshka_migration/);
    assert.deepEqual(provisioning.inputs.trim().split('\n'), [
        record.credentials.admin, record.credentials.runtime, record.credentials.runtime,
        record.credentials.migration, record.credentials.migration,
    ]);
});

test('Compose failures expose only process metadata and fixed diagnostic categories', (t) => {
    const bin = fs.mkdtempSync(path.join(tmpdir(), 'doshka-compose-errors-'));
    t.after(() => fs.rmSync(bin, { recursive: true, force: true }));
    fs.writeFileSync(path.join(bin, 'docker'), `#!${process.execPath}
const mode = process.env.MODE;
console.error(process.argv.at(-1), process.env.MIGRATION_DATABASE_URL, process.env.DETAIL);
console.log('  synthetic-stdout  ');
if (mode === 'signal') process.kill(process.pid, 'SIGTERM');
else if (mode === 'timeout') setTimeout(() => {}, 10000);
else if (mode === 'overflow') process.stderr.write('x'.repeat(2 * 1024 * 1024));
else if (mode !== 'success') process.exitCode = 17;
`, { mode: 0o700 });
    const adapter = dockerProvisioning({
        root: path.resolve(__dirname, '../..'), project: 'infrastructure',
        env: { PATH: bin }, target, readTarget: () => target,
    }, { settings, record, verify() {} });
    const run = (mode, detail = 'synthetic-secret-content') => adapter.docker(
        ['compose', 'synthetic-argument'], 'Compose failed.', {
            bindings: { MODE: mode, DETAIL: detail, MIGRATION_DATABASE_URL: 'postgresql://user:synthetic-password@fixture/db' },
            timeout: mode === 'timeout' ? 250 : 5000,
        },
    );
    for (const [stderr, expected] of [
        ['unknown flag: --synthetic-token', 'Unsupported Compose argument.'],
        ['network synthetic-name has active endpoints (synthetic-id)', 'Active endpoints prevented network removal.'],
        ['No such image: synthetic-image', 'Image unavailable or pull denied.'],
        ['pull access denied for synthetic-image', 'Image unavailable or pull denied.'],
        ['cannot create secret "synthetic-secret-content"', 'Secret delivery failed.'],
        ['unknown failure: synthetic-secret-content', ''],
    ]) {
        assert.throws(() => run('failure', stderr), {
            message: `Compose failed. Exit status 17.${expected ? ' ' + expected : ''}`,
        });
    }
    assert.throws(() => run('signal'), { message: 'Compose failed. Signal SIGTERM.' });
    assert.throws(() => run('timeout'), { message: /^Compose failed\. (?:Signal SIGTERM\. )?Compose timed out\.$/ });
    assert.throws(() => run('overflow'), {
        message: /^Compose failed\. (?:Exit status \d+\. )?(?:Signal SIGTERM\. )?Compose output exceeded the buffer limit\.$/,
    });
    assert.equal(run('success', 'unknown flag: --synthetic-token'), 'synthetic-stdout');
});

test('Docker inventory verifies service mounts and rejects nested pgAdmin storage', (t) => {
    const bin = fs.mkdtempSync(path.join(tmpdir(), 'doshka-inventory-test-'));
    t.after(() => fs.rmSync(bin, { recursive: true, force: true }));
    const mock = path.join(bin, 'mock');
    fs.writeFileSync(path.join(bin, 'docker'), `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const scenario = fs.readFileSync(path.join(__dirname, 'mock'), 'utf8');
const args = process.argv.slice(4);
const [resource, action] = args;
const expected = 'infrastructure|fixture-installation';
const mail = scenario.startsWith('mail');
const pg = scenario.startsWith('pg-');
const service = mail ? 'mailpit' : pg ? 'pgadmin' : 'database';
const volume = mail ? 'mailpit_data' : pg ? 'pgadmin_data' : 'db_data';
if (resource === 'network' && action === 'ls') {
    console.log('infrastructure_default');
} else if (resource === 'network' && action === 'inspect') {
    console.log('fixture-network|' + expected);
} else if (resource === 'volume' && action === 'ls') {
    console.log('infrastructure_' + volume);
} else if (resource === 'volume' && action === 'inspect') {
    console.log('2026-01-01T00:00:00Z|local|' + volume + '|' +
        (scenario === 'foreign' ? 'infrastructure|another-installation' : expected));
} else if (resource === 'ps') {
    console.log('a'.repeat(64) + '|infrastructure-' + service + '-1|running|infrastructure|' + service + '|fixture-installation');
} else if (resource === 'inspect') {
    const format = args.at(-1);
    if (format.includes('.HostConfig.Tmpfs')) {
        if (scenario === 'pg-tmpfs-map') console.log(JSON.stringify('/var/lib/pgadmin/cache'));
    } else if (format.includes('.Mounts')) {
        const mounts = [{
            Type: 'volume', Name: scenario.endsWith('wrong-mount') ? 'foreign' : 'infrastructure_' + volume,
            Destination: mail ? '/data' : pg ? '/var/lib/pgadmin' : '/var/lib/postgresql/data',
        }];
        if (scenario.startsWith('pg-delivery')) {
            mounts.push({ Type: 'bind', Destination: '/pgadmin4/servers.json', RW: false });
            if (scenario.endsWith('redirect')) mounts.push({ Type: 'bind', Destination: '/run/secrets' });
        } else if (pg) {
            mounts.push(
                { Type: 'bind', Destination: '/pgadmin4/local-servers.json' },
                { Type: 'bind', Destination: '/run/secrets/local_pgadmin_password' },
                { Type: 'bind', Destination: '/var/lib/pgadmin-other/files' }
            );
            if (scenario.startsWith('pg-nested-')) {
                mounts.push({ Type: scenario.slice(10), Destination: '/var/lib/pgadmin/storage/user' });
            }
        }
        console.log(JSON.stringify(mounts));
    } else if (format.includes('.Config.Image')) {
        console.log(mail ? 'axllent/mailpit:v1.35.1' : pg ? 'dpage/pgadmin4' : 'postgres:16');
    } else if (format.includes('.NetworkSettings.Networks')) {
        console.log(JSON.stringify({ infrastructure_default: { NetworkID: 'fixture-network', IPAddress: '172.20.0.2' } }));
    } else if (format.includes('.HostConfig.PortBindings')) {
        console.log(JSON.stringify(mail ? {
            '8025/tcp': [{ HostIp: scenario === 'mail-public' ? '0.0.0.0' : '127.0.0.1', HostPort: '8025' }],
            '1025/tcp': scenario === 'mail-smtp' ? [{ HostIp: '127.0.0.1', HostPort: '1025' }] : undefined,
        } : pg ? { '80/tcp': [{ HostIp: '127.0.0.1', HostPort: '5050' }] } : { '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '5432' }] }));
    } else {
        process.exitCode = 99;
    }
} else {
    process.exitCode = 99;
}
`, { mode: 0o700 });
    const adapter = dockerProvisioning({
        root: path.resolve(__dirname, '../..'), project: 'infrastructure',
        env: { PATH: bin }, target, readTarget: () => target,
    }, { settings, record, verify() {} });

    fs.writeFileSync(mock, 'pg-verified');
    assert.equal(adapter.resources().containers.pgadmin.address, '172.20.0.2');
    assert.throws(() => adapter.resources({ pgAdminDelivery: true }), /Local resources could not be verified/);
    fs.writeFileSync(mock, 'pg-delivery');
    assert.equal(adapter.resources({ pgAdminDelivery: true }).containers.pgadmin.address, '172.20.0.2');
    fs.writeFileSync(mock, 'pg-delivery-redirect');
    assert.throws(() => adapter.resources({ pgAdminDelivery: true }), /Local resources could not be verified/);
    fs.writeFileSync(mock, 'pg-wrong-mount');
    assert.throws(() => adapter.resources(), /Local resources could not be verified/);
    for (const scenario of ['pg-nested-volume', 'pg-nested-bind', 'pg-nested-tmpfs', 'pg-tmpfs-map']) {
        fs.writeFileSync(mock, scenario);
        assert.throws(() => adapter.resources(), /Local resources could not be verified/, scenario);
    }
    fs.writeFileSync(mock, 'mail');
    assert.equal(adapter.resources().containers.mailpit.address, '172.20.0.2');
    for (const scenario of ['mail-public', 'mail-smtp', 'mail-wrong-mount']) {
        fs.writeFileSync(mock, scenario);
        assert.throws(() => adapter.resources(), /Local resources could not be verified/);
    }
    fs.writeFileSync(mock, 'verified');
    assert.equal(adapter.resources().containers.database.address, '172.20.0.2');
    fs.writeFileSync(mock, 'foreign');
    assert.throws(() => adapter.resources(), /Local resources could not be verified/);
    fs.writeFileSync(mock, 'wrong-mount');
    assert.throws(() => adapter.resources(), /Local resources could not be verified/);
});

test('recovery rejects pgAdmin driver options and reserves storage without copying or starting the holder', t => {
    const bin = fs.mkdtempSync(path.join(tmpdir(), 'doshka-pgadmin-test-'));
    t.after(() => fs.rmSync(bin, { recursive: true, force: true }));
    const holder = 'a'.repeat(64);
    const container = 'b'.repeat(64);
    fs.writeFileSync(path.join(bin, 'docker'), `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(4);
fs.appendFileSync(__dirname + '/calls', JSON.stringify(args) + '\\n');
if (args[0] === 'create') console.log('${holder}');
if (args[1] === 'inspect' && args.at(-1).includes('.Options')) {
    const tag = args.at(-1).includes('com.doshka.local.recovery') ? 'unique' : '';
    console.log('identity|' + tag + '|' + (fs.existsSync(__dirname + '/unsafe') ? '1' : '0'));
}
`, { mode: 0o700 });
    const ops = dockerProvisioning({
        root: path.resolve(__dirname, '../..'), project: record.project,
        env: { PATH: bin }, target, readTarget: () => target,
    }, { settings, record, verify() {} });
    ops.createReplacement('unique', 'pgadmin_data');
    ops.verifyReplacement('unique', 'identity', 'pgadmin_data');
    ops.verifyReplacement(null, 'identity', 'pgadmin_data');
    assert.throws(() => ops.verifyReplacement('other', 'identity', 'pgadmin_data'), /pgAdmin/);
    fs.writeFileSync(path.join(bin, 'unsafe'), '');
    for (const id of ['unique', null]) {
        assert.throws(() => ops.verifyReplacement(id, 'identity', 'pgadmin_data'), /pgAdmin/);
    }
    assert.throws(() => ops.withPgAdminVolume(() => { throw Error('changed'); }), /changed/);
    ops.withPgAdminVolume(() => ops.ensure('pgadmin', undefined, settings.DATABASE_USERNAME, true));
    ops.startPgAdmin(container);
    const calls = fs.readFileSync(path.join(bin, 'calls'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.equal(calls[0].at(-1), 'infrastructure_pgadmin_data');
    assert.ok(calls[0].includes('com.docker.compose.volume=pgadmin_data'));
    const [reserve, release, again, bind, done, start] = calls.slice(-6);
    assert.ok(reserve.includes('type=volume,source=infrastructure_pgadmin_data,target=/var/lib/pgadmin,readonly,volume-nocopy'));
    assert.deepEqual(reserve, again);
    assert.deepEqual(release, ['rm', holder]);
    assert.deepEqual(done, release);
    assert.deepEqual(bind.slice(-6), ['create', '--no-recreate', '--no-build', '--pull', 'never', 'pgadmin']);
    assert.deepEqual(start, ['start', container]);
});

function pgAdminDeliveryFixture(t) {
    const bin = fs.mkdtempSync(path.join(tmpdir(), 'doshka-delivery-'));
    t.after(() => fs.rmSync(bin, { recursive: true, force: true }));
    const id = 'c'.repeat(64);
    const admin = settings.DATABASE_USERNAME;
    const password = record.credentials.pgadmin;
    const preset = pgAdminPreset(admin, record.database);
    fs.writeFileSync(path.join(bin, 'docker'), `#!${process.execPath}
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const scenario = __dirname + '/startup';
if (process.argv.at(-1) === '[{{json .Config.Entrypoint}},{{json .Config.Cmd}}]') {
    const kind = process.argv[4];
    assert.ok(kind === 'container' || kind === 'image');
    assert.deepEqual(process.argv.slice(5, 8), ['inspect', kind === 'container' ? '${id}' : 'sha256:' + 'd'.repeat(64), '--format']);
    const values = fs.existsSync(scenario) ? JSON.parse(fs.readFileSync(scenario, 'utf8')) : {};
    const output = values[kind] ?? JSON.stringify([['/entrypoint.sh'], kind === 'image' ? null : []]);
    if (output === 'fail') {
        console.error('${password}');
        process.exit(1);
    }
    console.log(output);
    process.exit(0);
}
if (process.argv[4] === 'image' || process.argv[4] === 'inspect') {
    const changed = process.argv[4] === 'image' && fs.existsSync(__dirname + '/changed');
    console.log('sha256:' + (changed ? 'c' : 'd').repeat(64));
    process.exit(0);
}
if (fs.existsSync(scenario)) fs.writeFileSync(__dirname + '/copied', '');
assert.deepEqual(process.argv.slice(2), ['--host', '${target.endpoint}', 'cp', '-a', '-', '${id}:/']);
assert.ok(!JSON.stringify(process.env).includes('${password}'));
const input = fs.readFileSync(0);
const tar = (...args) => execFileSync('/usr/bin/tar', args, { input, encoding: 'utf8' });
const secret = 'run/secrets/local_pgadmin_password';
const config = 'pgadmin4/local-servers.json';
assert.deepEqual(tar('-tf', '-').trim().split('\\n'), [secret, config]);
assert.equal(tar('-xOf', '-', secret), '${password}');
assert.equal(tar('-xOf', '-', config), ${JSON.stringify(preset)});
const field = offset => parseInt(input.toString('ascii', offset, offset + 7), 8);
assert.deepEqual([field(100), field(108), field(1124), field(1132)], [0o400, 5050, 0o444, 0]);
if (fs.existsSync(__dirname + '/fail')) {
    console.error('${password}');
    process.exitCode = 1;
}
`, { mode: 0o700 });
    const ops = dockerProvisioning({
        root: path.resolve(__dirname, '../..'), project: record.project,
        env: { PATH: bin }, target, readTarget: () => target,
    }, { settings, record, verify() {} });
    return { ops, bin, id, admin };
}

test('pgAdmin recovery streams only the password and preset to the exact ID and sanitizes copy failures', t => {
    const { ops, bin, id, admin } = pgAdminDeliveryFixture(t);
    assert.throws(() => ops.deliverPgAdminFiles('pgadmin', admin), /could not be verified/);
    assert.throws(() => ops.deliverPgAdminFiles(id, 'foreign'), /could not be verified/);
    ops.deliverPgAdminFiles(id, admin);
    assert.deepEqual(fs.readdirSync(bin), ['docker']);
    fs.writeFileSync(path.join(bin, 'fail'), '');
    assert.throws(() => ops.deliverPgAdminFiles(id, admin), {
        message: 'Could not deliver managed pgAdmin files. Preserve storage and retry setup.',
    });
    fs.writeFileSync(path.join(bin, 'changed'), '');
    assert.throws(() => ops.deliverPgAdminFiles(id, admin), /pgAdmin image changed/);
});

test('pgAdmin delivery requires the immutable image startup defaults before copying credentials', t => {
    const { ops, bin, id, admin } = pgAdminDeliveryFixture(t);
    const copied = path.join(bin, 'copied');
    const scenario = values => fs.writeFileSync(path.join(bin, 'startup'), JSON.stringify(values));
    const entrypoint = ['/entrypoint.sh'];
    const canary = record.credentials.pgadmin;
    for (const fields of [[[canary], null], [entrypoint, [canary]], [null, entrypoint]]) {
        scenario({ container: JSON.stringify(fields) });
        assert.throws(() => ops.deliverPgAdminFiles(id, admin), {
            message: 'The pgAdmin startup configuration differs from the verified image. Review Local recovery.',
        });
    }
    for (const kind of ['container', 'image']) {
        for (const output of ['fail', '', canary, '[]', '[null,null]', JSON.stringify([entrypoint, [42]])]) {
            scenario({ [kind]: output });
            assert.throws(() => ops.deliverPgAdminFiles(id, admin), {
                message: 'Could not verify pgAdmin startup configuration. Review Local recovery.',
            });
        }
    }
    assert.equal(fs.existsSync(copied), false);
    const defaults = JSON.stringify([entrypoint, ['--serve', 'local']]);
    scenario({ image: defaults, container: defaults });
    ops.deliverPgAdminFiles(id, admin);
    assert.ok(fs.existsSync(copied));
});
