const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const {
    chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync,
} = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const { parseEnv } = require('node:util');
const { managedBindings } = require('../local-managed-config.cjs');

const modulePath = path.resolve(__dirname, '../local-managed-config.cjs');
const repository = path.resolve(__dirname, '../..');
const prepareScript = `
const { prepareManaged } = require(process.argv[1]);
const root = process.argv[2];
const { join } = require('node:path');
const { existsSync, writeFileSync } = require('node:fs');
let checks = 0;
try {
    prepareManaged({
        root, envFile: join(root, 'infrastructure', '.env'), daemon: process.env.FIXTURE_DAEMON, project: 'infrastructure',
        checkFresh() {
            if (process.env.EXISTING_RESOURCES) throw new Error('Existing Local project resources were found.');
            if (++checks === 2 && process.env.FIXTURE_PAUSE) {
                writeFileSync(join(process.env.FIXTURE_PAUSE, 'locked'), '');
                const deadline = Date.now() + 5000;
                const wait = new Int32Array(new SharedArrayBuffer(4));
                while (!existsSync(join(process.env.FIXTURE_PAUSE, 'release'))) {
                    if (Date.now() > deadline) throw new Error('Test did not release the setup lock.');
                    Atomics.wait(wait, 0, 0, 10);
                }
            }
        },
    });
    console.log('configuration prepared');
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
`;

function fixture(t) {
    const directory = mkdtempSync(path.join(tmpdir(), 'doshka-managed-test-'));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const root = path.join(directory, 'checkout');
    const home = path.join(directory, 'home');
    mkdirSync(path.join(root, 'infrastructure'), { recursive: true });
    mkdirSync(home);
    const config = path.join(root, 'infrastructure', '.env');
    const store = path.join(home, '.doshka', 'local');
    const run = ({ checkout = root, existingResources = false, daemon = 'synthetic-daemon', pause = false } = {}) => new Promise((resolve) => {
        const subprocess = spawn(process.execPath, ['-e', prepareScript, modulePath, checkout], {
            env: {
                HOME: home, FIXTURE_DAEMON: daemon,
                ...(existingResources && { EXISTING_RESOURCES: '1' }),
                ...(pause && { FIXTURE_PAUSE: directory }),
            },
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        let output = '';
        subprocess.stdout.on('data', (chunk) => { output += chunk; });
        subprocess.stderr.on('data', (chunk) => { output += chunk; });
        subprocess.on('close', (status) => resolve({ status, output }));
    });
    const record = () => path.join(store, readdirSync(store).find((name) => name.endsWith('.json')));
    return { directory, root, home, config, store, run, record };
}

test('creates a private installation record and publishes a non-secret Local config once', async (t) => {
    const local = fixture(t);
    const result = await local.run();
    assert.equal(result.status, 0, result.output);
    const recordPath = local.record();
    const config = readFileSync(local.config, 'utf8');
    const bytes = readFileSync(recordPath, 'utf8');
    const record = JSON.parse(bytes);
    assert.equal(parseEnv(config).DOSHKA_LOCAL_INSTALLATION_ID, record.id);
    assert.equal(statSync(path.dirname(local.store)).mode & 0o777, 0o700);
    assert.equal(statSync(local.store).mode & 0o777, 0o700);
    assert.equal(statSync(recordPath).mode & 0o777, 0o600);
    assert.equal(statSync(local.config).mode & 0o777, 0o600);
    const values = Object.values(record.credentials);
    assert.equal(new Set(values).size, 6);
    for (const value of values) {
        assert.equal(Buffer.from(value, 'base64url').length, 32);
        assert.ok(!config.includes(value) && !result.output.includes(value));
    }

    for (const configPresent of [true, false]) {
        // An interrupted publish can leave a complete record without a checkout config.
        if (!configPresent) unlinkSync(local.config);
        const repeated = await local.run();
        assert.equal(repeated.status, 0, repeated.output);
        assert.ok(readFileSync(recordPath, 'utf8') === bytes && readFileSync(local.config, 'utf8') === config);
    }
});

test('concurrent setup publishes one installation without replacement', async (t) => {
    const local = fixture(t);
    const results = await Promise.all([local.run(), local.run(), local.run()]);
    assert.ok(results.some(({ status }) => status === 0));
    for (const result of results.filter(({ status }) => status !== 0)) {
        assert.match(result.output, /locked|appeared concurrently/);
    }
    assert.equal(readdirSync(local.store).length, 1);
    assert.equal(parseEnv(readFileSync(local.config, 'utf8')).DOSHKA_LOCAL_INSTALLATION_ID,
        JSON.parse(readFileSync(local.record(), 'utf8')).id);
});

test('interrupted setup refuses a different daemon and resumes only its original record', async (t) => {
    const local = fixture(t);
    assert.equal((await local.run()).status, 0);
    const record = local.record();
    const originalRecord = readFileSync(record);
    const originalConfig = readFileSync(local.config);
    unlinkSync(local.config);

    const refused = await local.run({ daemon: 'other-daemon' });
    assert.equal(refused.status, 1);
    assert.match(refused.output, /checkout already has a managed record for a different Docker target/);
    assert.equal(existsSync(local.config), false);
    assert.deepEqual(readdirSync(local.store), [path.basename(record)]);
    assert.deepEqual(readFileSync(record), originalRecord);

    const resumed = await local.run();
    assert.equal(resumed.status, 0, resumed.output);
    assert.deepEqual(readFileSync(local.config), originalConfig);
    assert.deepEqual(readFileSync(record), originalRecord);
});

test('a checkout cannot publish two records in concurrent setup on different daemons', async (t) => {
    const local = fixture(t);
    const first = local.run({ pause: true });
    try {
        const deadline = Date.now() + 3000;
        while (!existsSync(path.join(local.directory, 'locked'))) {
            assert.ok(Date.now() < deadline, 'First setup did not reach the locked phase.');
            await delay(10);
        }
        const second = await local.run({ daemon: 'other-daemon' });
        assert.equal(second.status, 1);
        assert.match(second.output, /another run or a stale lock/);
        assert.equal(existsSync(local.config), false);
    } finally {
        writeFileSync(path.join(local.directory, 'release'), '');
        await first;
    }
    const result = await first;
    assert.equal(result.status, 0, result.output);
    const entry = JSON.parse(readFileSync(local.record(), 'utf8'));
    assert.equal(entry.daemon, 'synthetic-daemon');
    assert.equal(readdirSync(local.store).length, 1);
    assert.equal(parseEnv(readFileSync(local.config, 'utf8')).DOSHKA_LOCAL_INSTALLATION_ID, entry.id);
});

test('manual files, existing resources, and another checkout are not adopted', async (t) => {
    const local = fixture(t);
    const manual = 'DATABASE_PASSWORD=synthetic_manual_canary\n';
    writeFileSync(local.config, manual);
    const refused = await local.run();
    assert.equal(refused.status, 1);
    assert.match(refused.output, /manual Local configuration/);
    assert.doesNotMatch(refused.output, /synthetic_manual_canary/);
    assert.equal(readFileSync(local.config, 'utf8'), manual);
    assert.ok(!existsSync(local.store));
    unlinkSync(local.config);
    const volumes = await local.run({ existingResources: true });
    assert.equal(volumes.status, 1);
    assert.match(volumes.output, /Existing Local project resources/);
    assert.ok(!existsSync(local.config) && !existsSync(local.store));

    assert.equal((await local.run()).status, 0);
    const differentCheckout = path.join(local.root, '..', 'other');
    mkdirSync(path.join(differentCheckout, 'infrastructure'), { recursive: true });
    const conflict = await local.run({ checkout: differentCheckout });
    assert.equal(conflict.status, 1);
    assert.match(conflict.output, /Conflicting managed Local installation/);
    assert.ok(!existsSync(path.join(differentCheckout, 'infrastructure', '.env')));
});

test('unsafe directories, symlinks, and records are refused without automatic repair', async (t) => {
    const local = fixture(t);
    const parent = path.dirname(local.store);
    mkdirSync(parent, { mode: 0o755 });
    assert.match((await local.run()).output, /Unsafe managed store permissions/);
    chmodSync(parent, 0o700);
    symlinkSync(local.root, local.store);
    assert.match((await local.run()).output, /Unsafe managed store permissions/);
    unlinkSync(local.store);

    assert.equal((await local.run()).status, 0);
    const record = local.record();
    chmodSync(record, 0o644);
    assert.match((await local.run()).output, /Unsafe managed credential file/);
    assert.equal(statSync(record).mode & 0o777, 0o644);
    chmodSync(record, 0o600);
    writeFileSync(record, '{"credentials":"synthetic_malformed_canary"');
    const result = await local.run();
    assert.equal(result.status, 1);
    assert.match(result.output, /record is incomplete or invalid/);
    assert.doesNotMatch(result.output, /synthetic_malformed_canary/);
});

test('missing records and stale setup locks fail closed', async (t) => {
    const local = fixture(t);
    assert.equal((await local.run()).status, 0);
    const record = local.record();
    unlinkSync(record);
    assert.match((await local.run()).output, /record is missing/);
    unlinkSync(local.config);
    mkdirSync(path.join(local.store, 'setup.lock'), { mode: 0o700 });
    const result = await local.run();
    assert.equal(result.status, 1);
    assert.match(result.output, /another run or a stale lock/);
    assert.ok(!existsSync(local.config) && !existsSync(record));
});

test('managed Compose isolates credentials and preserves resource definitions during initial migration', () => {
    const record = {
        database: 'doshka_local',
        credentials: Object.fromEntries(['admin', 'migration', 'runtime', 'pgadmin', 'accessSigning', 'refreshSigning']
            .map((key) => [key, 'synthetic_secret_' + key])),
    };
    const env = {
        HOME: process.env.HOME, PATH: process.env.PATH,
        FRONTEND_PORT: '5173', PORT: '4000', DATABASE_PORT: '5432', PGADMIN_PORT: '5050',
        DATABASE_NAME: 'doshka_local', DATABASE_USERNAME: 'doshka_admin', PGADMIN_EMAIL: 'pgadmin@example.com',
        DOSHKA_LOCAL_INSTALLATION_ID: 'fixture-managed-installation',
    };
    function compose(overlays, bindings) {
        const output = execFileSync('docker', [
            'compose', '-p', 'managed-config-test', '--env-file', '/dev/null',
            '-f', 'infrastructure/docker-compose.yml', ...overlays.flatMap((file) => ['-f', file]),
            '--profile', '*', 'config', '--format', 'json',
        ], { cwd: repository, env: { ...env, ...bindings }, encoding: 'utf8' });
        assert.doesNotMatch(output, /synthetic_secret_/);
        return JSON.parse(output);
    }

    const bindings = managedBindings(record, 'runtime');
    assert.ok(!bindings.DOSHKA_RUNTIME_CONFIG_SECRET.includes(record.credentials.admin));
    assert.ok(!bindings.DOSHKA_RUNTIME_CONFIG_SECRET.includes(record.credentials.migration));
    assert.ok(!bindings.DOSHKA_RUNTIME_CONFIG_SECRET.includes(record.credentials.pgadmin));
    assert.equal(bindings.MIGRATION_DATABASE_URL, undefined);
    const managed = compose(['infrastructure/docker-compose.managed.yml'], bindings);
    const grants = Object.fromEntries(Object.entries(managed.services).map(([name, service]) => [
        name, service.secrets?.map(({ source }) => source) ?? [],
    ]));
    assert.deepEqual(grants, {
        database: ['local_database_admin'], doshka_web_api: ['local_runtime_config'],
        doshka_web_client: [], pgadmin: ['local_pgadmin_password'], mailpit: [],
    });
    assert.equal(managed.services.database.environment.POSTGRES_PASSWORD, undefined);
    assert.equal(managed.services.database.environment.POSTGRES_HOST_AUTH_METHOD, 'scram-sha-256');
    assert.equal(managed.services.pgadmin.environment.PGADMIN_DEFAULT_PASSWORD, undefined);
    assert.equal(managed.services.pgadmin.environment.PGADMIN_DEFAULT_PASSWORD_FILE, '/run/secrets/local_pgadmin_password');
    assert.equal(managed.secrets.local_pgadmin_password.environment, 'DOSHKA_PGADMIN_SECRET');
    assert.equal(managed.services.pgadmin.secrets[0].uid, '5050');
    assert.equal(managed.services.pgadmin.user, undefined);
    assert.equal(managed.services.pgadmin.volumes.some(({ target }) => target === '/pgadmin4/pgpass'), false);
    assert.equal(managed.services.pgadmin.environment.PGADMIN_SERVER_JSON_FILE, '/pgadmin4/local-servers.json');
    assert.equal(managed.services.pgadmin.environment.PGADMIN_REPLACE_SERVERS_ON_STARTUP, undefined);
    assert.equal(managed.volumes.db_data.labels['com.doshka.local.installation'], 'fixture-managed-installation');
    assert.equal(managed.volumes.pgadmin_data.labels['com.doshka.local.installation'], 'fixture-managed-installation');
    assert.equal(managed.services.doshka_web_api.environment.DOSHKA_MANAGED_RUNTIME, 'true');
    for (const service of Object.values(managed.services)) {
        assert.equal(service.build?.secrets, undefined);
        assert.equal(service.build?.args, undefined);
        assert.ok(service.secrets?.every(({ mode }) => mode === 256 || mode === '0400') ?? true);
    }

    const migrationBindings = managedBindings(record, 'migration');
    assert.deepEqual(Object.keys(migrationBindings), ['MIGRATION_DATABASE_URL']);
    assert.match(migrationBindings.MIGRATION_DATABASE_URL, /doshka_migration:synthetic_secret_migration@database/);
    const migration = compose(['infrastructure/docker-compose.migration.yml'], migrationBindings);
    assert.deepEqual(Object.keys(migration.secrets), ['migration_database_url']);
    assert.equal(migration.services.doshka_web_api.secrets, undefined);
    assert.equal(migration.services.doshka_web_client.secrets, undefined);

    const initial = compose([
        'infrastructure/docker-compose.migration.yml',
        'infrastructure/docker-compose.initial-migration.yml',
    ], {
        ...migrationBindings,
        DOSHKA_LOCAL_MIGRATION_IMAGE: 'sha256:' + 'a'.repeat(64),
        DOSHKA_LOCAL_MIGRATION_SCOPE: '{}',
    });
    assert.equal(managed.networks.default.labels['com.doshka.local.installation'], env.DOSHKA_LOCAL_INSTALLATION_ID);
    assert.deepEqual(initial.networks, managed.networks);
    const { mailpit_data: inbox, ...sharedVolumes } = managed.volumes;
    assert.deepEqual(initial.volumes, sharedVolumes);
    assert.equal(initial.services.mailpit, undefined);
    assert.equal(inbox.labels['com.doshka.local.installation'], env.DOSHKA_LOCAL_INSTALLATION_ID);
    const mailpit = managed.services.mailpit;
    assert.equal(mailpit.image, 'axllent/mailpit:v1.35.1');
    assert.equal(mailpit.labels['com.doshka.local.installation'], env.DOSHKA_LOCAL_INSTALLATION_ID);
    assert.deepEqual(mailpit.environment, { MP_DATABASE: '/data/mailpit.db', MP_QUIET: 'true' });
    assert.deepEqual(mailpit.volumes.map(({ source, target }) => [source, target]), [['mailpit_data', '/data']]);
    assert.deepEqual(mailpit.ports.map(({ host_ip, published, target }) => [host_ip, published, target]),
        [['127.0.0.1', '8025', 8025]]);
    for (const resource of [migration.networks.default, migration.volumes.db_data, migration.volumes.pgadmin_data]) {
        assert.equal(resource.labels?.['com.doshka.local.installation'], undefined);
    }
});

async function recoveryFixture(t, migrated = true) {
    const local = fixture(t);
    assert.equal((await local.run()).status, 0);
    const file = local.record();
    const { id } = JSON.parse(readFileSync(file));
    const checkpoints = {
        'provision-intent': id,
        'cluster-id': '123456\n2026-01-01T00:00:00Z|local|db_data|infrastructure|' + id,
    };
    if (migrated) checkpoints['migration-intent'] = JSON.stringify({
        installation: id, cluster: '123456', artifact: {
            image: 'sha256:' + 'a'.repeat(64),
            manifest: [{ name: 'InitSchema1772654285985', sha256: 'b'.repeat(64) }],
        },
    });
    for (const [name, value] of Object.entries(checkpoints)) {
        writeFileSync(file + '.' + name, value + '\n', { mode: 0o600 });
    }
    function run(body, interrupt = '') {
        const script = `
            const fs = require('node:fs');
            const unlink = fs.unlinkSync;
            const canonical = fs.realpathSync(process.argv[3]);
            fs.unlinkSync = path => {
                if (path === canonical + '.' + process.argv[4]) throw Error('interrupted');
                unlink(path);
            };
            if (process.argv[4] === 'collision') {
                require('node:crypto').randomUUID = () => '00000000-0000-4000-8000-000000000001';
            }
            const { withProvisioningRecord } = require(process.argv[1]);
            const root = process.argv[2];
            withProvisioningRecord({ root, envFile: root + '/infrastructure/.env',
                daemon: 'synthetic-daemon', project: 'infrastructure' }, managed => {
                const { recovery } = managed;
                const file = process.argv[3];
                ${body}
            }).catch(error => { console.error(error.message); process.exitCode = 1; });
        `;
        return execFileSync(process.execPath, ['-e', script, modulePath, local.root, file, interrupt],
            { env: { HOME: local.home }, encoding: 'utf8', stdio: 'pipe' });
    }
    return { ...local, file, checkpoints, run, archives: path.join(local.store, 'recovery') };
}

const archive = 'recovery.archive(recovery.snapshot());';
const resume = 'recovery.resume(recovery.pending());';

test('recovery archives only previous checkpoints, preserves credentials and keeps distinct archives', async (t) => {
    for (const migrated of [false, true]) {
        const f = await recoveryFixture(t, migrated);
        const config = readFileSync(f.config);
        const record = readFileSync(f.file);
        const unrelated = path.join(f.store, 'other.json.cluster-id');
        writeFileSync(unrelated, 'untouched');
        f.run(archive);
        const [name] = readdirSync(f.archives);
        const saved = path.join(f.archives, name);
        const bytes = readFileSync(saved, 'utf8');
        assert.equal(statSync(f.archives).mode & 0o777, 0o700);
        assert.equal(statSync(saved).mode & 0o777, 0o600);
        assert.deepEqual(JSON.parse(bytes).checkpoints, f.checkpoints);
        for (const value of Object.values(JSON.parse(record).credentials)) assert.ok(!bytes.includes(value));
        for (const key of Object.keys(f.checkpoints)) assert.ok(!existsSync(f.file + '.' + key));
        f.run(resume);
        assert.throws(() => f.run('recovery.finish(recovery.pending());'), /replacement/);
        f.run(`
            managed.intent.write(managed.record.id);
            managed.cluster.write('999\\n2026-02-01T00:00:00Z|local|db_data|infrastructure|' + managed.record.id);
            recovery.finish(recovery.pending());
        `);
        f.run(archive);
        assert.equal(readdirSync(f.archives).length, 2);
        assert.equal(readFileSync(saved, 'utf8'), bytes);
        assert.deepEqual(readFileSync(f.config), config);
        assert.deepEqual(readFileSync(f.file), record);
        assert.equal(readFileSync(unrelated, 'utf8'), 'untouched');
    }
});

test('interrupted recovery resumes only the same protected archive at each checkpoint removal', async (t) => {
    for (const key of ['provision-intent', 'migration-intent', 'cluster-id']) {
        const f = await recoveryFixture(t);
        assert.throws(() => f.run(archive, key), /interrupted/);
        assert.throws(() => f.run(archive), /pending/);
        f.run(resume);
        assert.equal(readdirSync(f.archives).length, 1);
        for (const name of Object.keys(f.checkpoints)) assert.ok(!existsSync(f.file + '.' + name));
    }
});

test('recovery refuses unsafe archives, stale approval, concurrent setup and changed checkpoints', async (t) => {
    const f = await recoveryFixture(t);
    symlinkSync(f.home, f.archives);
    assert.throws(() => f.run(archive), /Unsafe/);
    unlinkSync(f.archives);
    mkdirSync(f.archives, { mode: 0o755 });
    chmodSync(f.archives, 0o755);
    assert.throws(() => f.run(archive), /Unsafe/);
    chmodSync(f.archives, 0o700);
    assert.throws(() => f.run(`
        const snapshot = recovery.snapshot();
        fs.writeFileSync(file + '.cluster-id', 'changed');
        recovery.archive(snapshot);
    `), /checkpoint/);
    writeFileSync(f.file + '.cluster-id', f.checkpoints['cluster-id'] + '\n');
    assert.throws(() => f.run(archive, 'provision-intent'), /interrupted/);
    writeFileSync(f.file + '.cluster-id', 'changed');
    assert.throws(() => f.run(resume), /checkpoint/);
    assert.ok(existsSync(f.file + '.provision-intent'));
    const saved = path.join(f.archives, readdirSync(f.archives)[0]);
    writeFileSync(saved, '{}');
    assert.throws(() => f.run(resume), /archive/);
    mkdirSync(path.join(f.store, 'setup.lock'));
    assert.throws(() => f.run(resume), /locked/);
});

test('recovery never replaces a colliding archive or follows a checkpoint symlink', async (t) => {
    const f = await recoveryFixture(t);
    mkdirSync(f.archives, { mode: 0o700 });
    const id = '00000000-0000-4000-8000-000000000001';
    const saved = path.join(f.archives, id + '.json');
    writeFileSync(saved, 'previous', { mode: 0o600 });
    assert.throws(() => f.run(archive, 'collision'), /overwritten/);
    assert.equal(readFileSync(saved, 'utf8'), 'previous');
    assert.ok(!existsSync(f.file + '.recovery'));
    unlinkSync(f.file + '.migration-intent');
    symlinkSync(f.file, f.file + '.migration-intent');
    assert.throws(() => f.run(archive), /Unsafe/);
    assert.ok(existsSync(f.file + '.cluster-id'));
    assert.deepEqual(readdirSync(f.archives), [id + '.json']);
});

test('the protected archive preserves the original pgAdmin decision across retries', async (t) => {
    for (const retained of [true, false]) {
        const f = await recoveryFixture(t);
        const identity = retained ? '2026-01-01T00:00:00Z|local|pgadmin_data|infrastructure|' + f.checkpoints['provision-intent'] : null;
        assert.throws(() => f.run("recovery.archive(recovery.snapshot(), 'foreign')"), /Invalid Local recovery archive/);
        f.run(`recovery.archive(recovery.snapshot(), ${JSON.stringify(identity)})`);
        assert.equal(JSON.parse(f.run('console.log(JSON.stringify(recovery.pending().pgAdminVolume))')), identity);
    }
});
