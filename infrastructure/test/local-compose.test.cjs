const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { scripts } = require('../../package.json');

function fixture(t) {
    const directory = mkdtempSync(path.join(tmpdir(), 'doshka-local-compose-'));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const checkout = path.join(directory, 'checkout');
    const infrastructure = path.join(checkout, 'infrastructure');
    const home = path.join(directory, 'home');
    const runner = path.join(infrastructure, 'local-compose.cjs');
    const envFile = path.join(infrastructure, '.env');
    const callsFile = path.join(directory, 'calls.jsonl');
    const mockFile = path.join(directory, 'mock.json');
    mkdirSync(infrastructure, { recursive: true });
    mkdirSync(path.join(checkout, 'webApi'));
    mkdirSync(home);
    const settings = [
        'FRONTEND_PORT=5173',
        'PORT=4000',
        'DATABASE_PORT=15432',
        'DATABASE_NAME=doshka_local',
        'DATABASE_USERNAME=synthetic_admin',
        'DATABASE_PASSWORD=synthetic_password',
        'PGADMIN_PORT=15050',
        'PGADMIN_EMAIL=pgadmin@example.com',
        'PGADMIN_PASSWORD=synthetic_pgadmin_password',
    ].join('\n');
    copyFileSync(path.join(__dirname, '..', 'local-compose.cjs'), runner);
    copyFileSync(path.join(__dirname, '..', 'local-doctor.cjs'), path.join(infrastructure, 'local-doctor.cjs'));
    copyFileSync(path.join(__dirname, '..', 'local-managed-config.cjs'), path.join(infrastructure, 'local-managed-config.cjs'));
    copyFileSync(path.join(__dirname, '..', 'local-provision.cjs'), path.join(infrastructure, 'local-provision.cjs'));
    copyFileSync(path.join(__dirname, '..', 'local-initial-schema.cjs'), path.join(infrastructure, 'local-initial-schema.cjs'));
    mkdirSync(path.join(infrastructure, 'postgres'));
    for (const sql of ['local-inventory.sql', 'local-provision.sql', 'local-schema-state.sql', 'local-runtime-grants.sql', 'local-reset.sql']) {
        copyFileSync(path.join(__dirname, '..', 'postgres', sql), path.join(infrastructure, 'postgres', sql));
    }
    writeFileSync(envFile, settings);
    writeFileSync(path.join(checkout, 'webApi', '.env.backend'), 'JWT_SECRET=synthetic_backend_canary');
    writeFileSync(path.join(directory, 'docker'), `#!${process.execPath}
const { appendFileSync, readFileSync } = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
const mock = JSON.parse(readFileSync(path.join(__dirname, 'mock.json'), 'utf8'));
appendFileSync(path.join(__dirname, 'calls.jsonl'), JSON.stringify(args) + '\\n');
if (args[0] === 'context') {
    console.log(args[1] === 'show' ? 'fixture' : mock.endpoint);
} else if (mock.setup) {
    if (args[2] === 'compose' && args[3] === 'version') {
        console.log('fixture-compose');
    } else if (args[2] === 'info') {
        console.log('fixture-daemon|linux');
    } else if (args[2] === 'volume' && args[3] === 'ls') {
        if (mock.setup.inventoryFailure) process.exit(1);
        console.log(mock.setup.volumes || '');
    } else if (mock.setup.failCreate && args[2] === 'image' && args[3] === 'ls') {
        console.log('postgres:16\\ndpage/pgadmin4:latest');
    } else if (args[2] === 'ps' || args[2] === 'network') {
        console.log('');
    } else {
        process.exitCode = 99;
    }
} else if (mock.doctor) {
    if (process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_PASSWORD || process.env.PGADMIN_PASSWORD) {
        appendFileSync(path.join(__dirname, 'calls.jsonl'), '["unexpected credential binding"]\\n');
        process.exit(99);
    }
    const command = args[2];
    if (command === 'compose' && args[3] === 'version') {
        console.log('fixture-compose');
        if (mock.doctor.composeFailure) {
            process.exitCode = 1;
        }
    } else if (command === 'info') {
        console.log(mock.doctor.os || 'linux');
        if (mock.doctor.daemonFailure) {
            console.error('synthetic_daemon_error_secret');
            process.exitCode = 1;
        }
    } else if (command === 'volume' && args[3] === 'ls') {
        console.log(mock.doctor.volumes || '');
    } else if (command === 'volume' && args[3] === 'inspect') {
        console.log(mock.doctor.labels || 'infrastructure|db_data');
    } else if (command === 'ps') {
        console.log(args.includes('-a') ? mock.doctor.containers || '' : mock.doctor.ports || '');
    } else {
        process.exitCode = 99;
    }
} else if (mock.checkCleanBuild) {
    const allowed = ['--context', 'fixture', 'compose', '--project-name', 'infrastructure',
        '--env-file', '/dev/null', '-f', 'infrastructure/docker-compose.yml', 'build'];
    if (JSON.stringify(args) !== JSON.stringify(allowed) ||
        Object.values(process.env).some((value) => value.includes('synthetic_build_canary'))) {
        process.exitCode = 99;
    }
} else {
    console.log(process.env.MIGRATION_DATABASE_URL ? 'migration binding supplied' : 'no migration binding');
}
`, { mode: 0o700 });
    writeFileSync(path.join(directory, 'open'), `#!${process.execPath}
require('node:fs').appendFileSync(require('node:path').join(__dirname, 'calls.jsonl'),
    JSON.stringify(['open', ...process.argv.slice(2)]) + '\\n');
`, { mode: 0o700 });
    const fakeTerminal = path.join(directory, 'fake-terminal.cjs');
    writeFileSync(fakeTerminal, `
Object.defineProperty(process.stdin, 'isTTY', { value: true });
Object.defineProperty(process.stderr, 'isTTY', { value: true });
require('node:readline/promises').createInterface = () => ({
    once() {},
    question: async (prompt) => {
        console.error(prompt);
        if (process.env.FIXTURE_ANSWER === 'approve-recovery') return prompt.match(/"(recover [a-f0-9]{16})"/)[1];
        return process.env.FIXTURE_ANSWER;
    },
    close() {},
});
`);
    return {
        run(command, { endpoint = 'unix:///fixture/docker.sock', answer, env = {}, args = [], doctor, setup, checkCleanBuild } = {}) {
            writeFileSync(callsFile, '');
            writeFileSync(mockFile, JSON.stringify({ endpoint, doctor, setup, checkCleanBuild }));
            const result = spawnSync(process.execPath, [
                ...(answer === undefined ? [] : ['--require', fakeTerminal]),
                runner,
                command,
                ...args,
            ], {
                cwd: tmpdir(),
                encoding: 'utf8',
                env: { PATH: directory, HOME: home, FIXTURE_ANSWER: answer, ...env },
            });
            const calls = readFileSync(callsFile, 'utf8').trim();
            return {
                ...result,
                calls: calls ? calls.split('\n').map((line) => JSON.parse(line)) : [],
            };
        },
        changeSetting(previous, replacement) {
            writeFileSync(envFile, settings.replace(previous, replacement));
        },
        store: path.join(home, '.doshka', 'local'),
        removeSettings() {
            unlinkSync(envFile);
            unlinkSync(path.join(checkout, 'webApi', '.env.backend'));
        },
    };
}

const compose = [
    '--context', 'fixture', 'compose', '--project-name', 'infrastructure', '--env-file', '/dev/null',
    '-f', 'infrastructure/docker-compose.yml', '-f', 'infrastructure/docker-compose.manual.yml',
];

test('public startup, shutdown, and database commands use fixed Local arguments', (t) => {
    const local = fixture(t);
    const operations = {
        dev: ['up', '-d'],
        stop: ['down'],
        ps: ['ps'],
        'db:start': ['up', '-d', 'database'],
        db: ['exec', 'database', 'sh', '-ec', 'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'],
        webApi: ['exec', 'doshka_web_api', 'sh'],
        webClient: ['exec', 'doshka_web_client', 'sh'],
    };
    for (const [command, expected] of Object.entries(operations)) {
        assert.equal(scripts[`docker:${command}`], `node infrastructure/local-compose.cjs ${command}`);
        const result = local.run(command, { env: { MIGRATION_DATABASE_URL: 'synthetic-secret' } });
        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(result.calls.at(-1), [...compose, ...expected]);
        assert.match(result.stdout, /no migration binding/);
    }
    assert.equal(scripts['docker:reset'], 'node infrastructure/local-compose.cjs reset');
    assert.equal(scripts['docker:stop:volumes'], undefined);
});

test('manual pgAdmin opens only the configured Local URL', (t) => {
    const result = fixture(t).run('pgAdmin');
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.calls.at(-1), ['open', 'http://localhost:15050']);
});

test('migration remains an explicit one-shot command and alone receives its binding', (t) => {
    const local = fixture(t);
    const result = local.run('migration:run', { env: { MIGRATION_DATABASE_URL: 'synthetic-secret' } });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.calls.at(-1), [
        ...compose, '-f', 'infrastructure/docker-compose.migration.yml',
        'run', '--rm', '--no-deps', '--build', 'migration',
    ]);
    assert.match(result.stdout, /migration binding supplied/);
});

test('rejects argument, inherited target, remote daemon and dotenv target overrides', (t) => {
    const local = fixture(t);
    for (const input of [
        { args: ['--volumes'] },
        { env: { DOCKER_HOST: 'tcp://fixture.invalid:2375' } },
        { env: { COMPOSE_FILE: 'another.yml' } },
        { env: { COMPOSE_PROJECT_NAME: 'another' } },
        { env: { APP_ENV: 'production' } },
        { env: { VITE_APP_ENV: 'test' } },
        { env: { DATABASE_NAME: 'another' } },
    ]) {
        const result = local.run('dev', input);
        assert.equal(result.status, 1);
        assert.deepEqual(result.calls, []);
    }
    const remote = local.run('dev', { endpoint: 'ssh://fixture.invalid' });
    assert.equal(remote.status, 1);
    assert.equal(remote.calls.length, 2);
    local.changeSetting('DATABASE_NAME=doshka_local', 'DATABASE_NAME=another');
    const wrongDatabase = local.run('dev');
    assert.equal(wrongDatabase.status, 1);
    assert.deepEqual(wrongDatabase.calls, []);
});

test('volume removal requires a terminal and the exact project-volume phrase', (t) => {
    const local = fixture(t);
    const command = 'maintenance:remove-volumes';
    assert.equal(scripts[`docker:${command}`], `node infrastructure/local-compose.cjs ${command}`);
    for (const answer of [undefined, 'yes', 'remove another_db_data']) {
        const result = local.run(command, { answer });
        assert.equal(result.status, 1);
        assert.equal(result.calls.length, 2);
    }
    const confirmed = local.run(command, { answer: 'remove infrastructure_db_data and infrastructure_pgadmin_data' });
    assert.equal(confirmed.status, 0, confirmed.stderr);
    assert.match(confirmed.stderr, /Docker context: fixture. Compose project: infrastructure/);
    assert.deepEqual(confirmed.calls.at(-1), [...compose, 'down', '--volumes']);
});

test('doctor inventories the Local project with a read-only Docker command allowlist', (t) => {
    const local = fixture(t);
    assert.equal(scripts['docker:doctor'], 'node infrastructure/local-compose.cjs doctor');
    const result = local.run('doctor', {
        doctor: {
            volumes: 'infrastructure_db_data',
            containers: 'database|running|Up (healthy)\npgadmin|exited|Exited (0)',
            ports: 'infrastructure|127.0.0.1:15432->5432/tcp',
        },
        env: { MIGRATION_DATABASE_URL: 'synthetic_migration_canary' },
    });
    assert.equal(result.status, 0, result.stdout);
    assert.match(result.stdout, /infrastructure_db_data has the expected Compose labels/);
    assert.match(result.stdout, /infrastructure_pgadmin_data is absent/);
    assert.match(result.stdout, /database is running \(healthy\)/);
    assert.match(result.stdout, /pgadmin is exited/);
    assert.match(result.stdout, /doshka_web_api has no container/);
    assert.match(result.stdout, /database authentication and schema readiness require separate checks/);
    assert.doesNotMatch(result.stdout + result.stderr, /synthetic_(password|backend_canary|migration_canary)/);
    assert.deepEqual(result.calls.map((args) => args.slice(0, args[0] === '--context' ? 4 : 2)), [
        ['context', 'show'],
        ['context', 'inspect'],
        ['--context', 'fixture', 'compose', 'version'],
        ['--context', 'fixture', 'info', '--format'],
        ['--context', 'fixture', 'volume', 'ls'],
        ['--context', 'fixture', 'volume', 'inspect'],
        ['--context', 'fixture', 'ps', '-a'],
        ['--context', 'fixture', 'ps', '--format'],
    ]);
});

test('doctor reports missing settings while still inspecting a supported Local daemon', (t) => {
    const local = fixture(t);
    local.removeSettings();
    const result = local.run('doctor', { doctor: {} });
    assert.equal(result.status, 1);
    assert.match(result.stdout, /infrastructure\/\.env is missing/);
    assert.match(result.stdout, /webApi\/\.env\.backend is absent/);
    assert.match(result.stdout, /infrastructure_db_data is absent/);
});

test('doctor reports placeholders and duplicate or invalid configured ports', (t) => {
    const local = fixture(t);
    for (const [previous, replacement, diagnostic] of [
        ['DATABASE_PASSWORD=synthetic_password', 'DATABASE_PASSWORD=<placeholder>', /Set DATABASE_PASSWORD/],
        ['DATABASE_PORT=15432', 'DATABASE_PORT=5173', /host ports must be distinct/],
        ['DATABASE_PORT=15432', 'DATABASE_PORT=65536', /host ports must be distinct/],
    ]) {
        local.changeSetting(previous, replacement);
        const result = local.run('doctor', { doctor: {} });
        assert.equal(result.status, 1);
        assert.match(result.stdout, diagnostic);
    }
});

test('doctor rejects overrides and remote contexts before daemon inventory', (t) => {
    const local = fixture(t);
    const override = local.run('doctor', { doctor: {}, env: { COMPOSE_PROJECT_NAME: 'other' } });
    assert.equal(override.status, 1);
    assert.deepEqual(override.calls, []);
    const remote = local.run('doctor', { doctor: {}, endpoint: 'ssh://fixture.invalid' });
    assert.equal(remote.status, 1);
    assert.match(remote.stdout, /require a Docker context with a local Unix socket/);
    assert.deepEqual(remote.calls.map((args) => args[0]), ['context', 'context']);
});

test('doctor reports unavailable tooling and does not relay raw daemon errors', (t) => {
    const local = fixture(t);
    const missing = local.run('doctor', { doctor: {}, env: { PATH: '/nonexistent' } });
    assert.equal(missing.status, 1);
    assert.match(missing.stdout, /Docker CLI is unavailable/);
    const noCompose = local.run('doctor', { doctor: { composeFailure: true } });
    assert.equal(noCompose.status, 1);
    assert.match(noCompose.stdout, /Docker Compose is unavailable/);
    const unreachable = local.run('doctor', { doctor: { daemonFailure: true } });
    assert.equal(unreachable.status, 1);
    assert.match(unreachable.stdout, /selected Docker daemon is unreachable/);
    assert.doesNotMatch(unreachable.stdout + unreachable.stderr, /synthetic_daemon_error_secret/);
    const wrongOs = local.run('doctor', { doctor: { os: 'windows' } });
    assert.equal(wrongOs.status, 1);
    assert.match(wrongOs.stdout, /daemon must use Linux containers/);
    for (const result of [noCompose, unreachable, wrongOs]) {
        assert.ok(result.calls.every((args) => !args.includes('volume') && !args.includes('ps')));
    }
});

test('doctor flags mismatched volume labels and other project port publications', (t) => {
    const local = fixture(t);
    const result = local.run('doctor', { doctor: {
        volumes: 'infrastructure_db_data',
        labels: 'another-project|db_data',
        ports: 'another-project|0.0.0.0:15430-15435->5430-5435/tcp, 0.0.0.0:5173->5173/udp, 80/tcp',
    } });
    assert.equal(result.status, 1);
    assert.match(result.stdout, /infrastructure_db_data has unexpected Compose labels/);
    assert.match(result.stdout, /DATABASE_PORT is published by a container outside the Local project/);
    assert.doesNotMatch(result.stdout, /FRONTEND_PORT is published/);
});

test('config-only setup dispatches only metadata checks and leaves managed startup gated', (t) => {
    const local = fixture(t);
    local.removeSettings();
    assert.equal(scripts['docker:setup'], 'node infrastructure/local-compose.cjs setup');
    const wrongMode = local.run('setup', { args: ['--force'] });
    assert.equal(wrongMode.status, 1);
    assert.deepEqual(wrongMode.calls, []);

    const result = local.run('setup', { args: ['--config-only'], setup: {} });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /configuration prepared.*provisioning and schema preparation/);
    assert.deepEqual(result.calls.map((args) => args[0] === 'context' ? args.slice(0, 2) : args.slice(2, 4)), [
        ['context', 'show'], ['context', 'inspect'], ['compose', 'version'], ['info', '--format'],
        ['volume', 'ls'], ['ps', '-aq'], ['network', 'ls'],
        ['volume', 'ls'], ['ps', '-aq'], ['network', 'ls'],
    ]);
    for (const command of ['dev', 'migration:run']) {
        const blocked = local.run(command, { setup: {} });
        assert.equal(blocked.status, 1);
        assert.ok(blocked.calls.every((call) => !call.includes('up') && !call.includes('run') && !call.includes('build')));
    }
    const build = local.run('build', {
        checkCleanBuild: true,
        env: { JWT_SECRET: 'synthetic_build_canary', MIGRATION_DATABASE_URL: 'synthetic_build_canary' },
    });
    assert.equal(build.status, 0, build.stderr);
    const doctor = local.run('doctor', { doctor: {} });
    assert.equal(doctor.status, 0, doctor.stdout);
    assert.match(doctor.stdout, /mailpit_data is absent/);
    const conflict = local.run('doctor', { doctor: {
        containers: 'mailpit|running|Up (healthy)',
        ports: 'other|127.0.0.1:8025->8025/tcp',
    } });
    assert.equal(conflict.status, 1);
    assert.match(conflict.stdout, /mailpit is running/);
    assert.match(conflict.stdout, /Mailpit.*8025.*is published/);
    assert.match(doctor.stdout, /Managed configuration is present. Credential record and provisioning state are unverified/);
    assert.doesNotMatch(doctor.stdout, /webApi\/\.env\.backend is absent/);
});

test('managed installations reject manual-only commands before Docker or browser dispatch', (t) => {
    const local = fixture(t);
    local.removeSettings();
    const setup = local.run('setup', { args: ['--config-only'], setup: {} });
    assert.equal(setup.status, 0, setup.stderr);
    for (const command of ['db:start', 'db', 'webApi', 'webClient', 'pgAdmin', 'maintenance:remove-volumes']) {
        const blocked = local.run(command);
        assert.equal(blocked.status, 1);
        assert.equal(blocked.stderr.trim(),
            `docker:${command} is available only for manually configured Local installations. Managed setup does not enable this command.`);
        assert.deepEqual(blocked.calls, []);
    }
    for (const [command, args] of [['ps', ['ps']], ['logs', ['logs', '-f']], ['build:no-cache', ['build', '--no-cache']]]) {
        const result = local.run(command);
        assert.equal(result.status, 0, result.stderr);
        const overlay = command === 'ps' || command === 'logs'
            ? ['-f', 'infrastructure/docker-compose.managed.yml'] : [];
        assert.deepEqual(result.calls.at(-1), [...compose.slice(0, -2), ...overlay, ...args]);
    }
});

test('reset requires Managed Local, fixed arguments, a terminal and a verified Local target', (t) => {
    const local = fixture(t);
    assert.match(local.run('reset').stderr, /requires a verified Managed Local/);
    local.removeSettings();
    const setup = local.run('setup', { args: ['--config-only'], setup: {} });
    assert.equal(setup.status, 0, setup.stderr);
    for (const [options, reason] of [
        [{}, /interactive terminal/],
        [{ args: ['--force'] }, /without additional arguments/],
        [{ env: { APP_ENV: 'test' } }, /Unset APP_ENV/],
        [{ env: { APP_ENV: 'production' } }, /Unset APP_ENV/],
        [{ env: { DOCKER_HOST: 'tcp:\/\/remote' } }, /Unset DOCKER_HOST/],
        [{ answer: 'yes', endpoint: 'tcp://remote' }, /local Unix socket/],
        [{ answer: 'yes', setup: {} }, /volume is missing or changed/],
    ]) {
        const result = local.run('reset', options);
        assert.equal(result.status, 1, result.stderr);
        assert.match(result.stderr, reason);
        assert.ok(result.calls.every((args) => !args.some((arg) => ['exec', 'up', 'run', 'down', 'start'].includes(arg))));
    }
});

test('only full setup diagnoses confirmed volume absence without changing installation files', (t) => {
    const local = fixture(t);
    local.removeSettings();
    const result = local.run('setup', { args: ['--config-only'], setup: {} });
    assert.equal(result.status, 0, result.stderr);
    const record = path.join(local.store, readdirSync(local.store).find(file => file.endsWith('.json')));
    const { id } = JSON.parse(readFileSync(record, 'utf8'));
    writeFileSync(record + '.provision-intent', id, { mode: 0o600 });
    writeFileSync(record + '.cluster-id', '123456\n2026-01-01T00:00:00Z|local|db_data|infrastructure|' + id, { mode: 0o600 });
    const files = () => readdirSync(local.store).map(file => [file, readFileSync(path.join(local.store, file))]);
    const before = files();
    for (const [command, setup, reason, answer] of [
        ['setup', {}, /infrastructure_db_data is missing[\s\S]*interactive terminal/],
        ['setup', {}, /Type "recover [a-f0-9]{16}"[\s\S]*cancelled/, 'yes'],
        ['setup', {}, /Local recover cancelled/, ''],
        ['setup', { inventoryFailure: true }, /could not be verified/],
        ['dev', {}, /volume is missing or changed/],
    ]) {
        const run = local.run(command, { setup, answer });
        assert.equal(run.status, 1, run.stderr);
        assert.match(run.stderr, reason);
        assert.deepEqual(files(), before);
        assert.ok(run.calls.every(args => args[0] === 'context' ||
            ['info', 'ps', 'network ls', 'volume ls', 'compose version'].includes(
                ['info', 'ps'].includes(args[2]) ? args[2] : args.slice(2, 4).join(' '))));
    }

    // Simulate a Docker failure after archival, then repeat the same scoped operation.
    const archives = path.join(local.store, 'recovery');
    let previous;
    for (let attempt = 0; attempt < 2; attempt++) {
        const run = local.run('setup', { setup: { failCreate: true }, answer: 'approve-recovery' });
        assert.equal(run.status, 1);
        assert.match(run.stderr, /Could not create the replacement volume/);
        assert.match(run.stderr, /Recovery is incomplete/);
        assert.deepEqual(run.calls.at(-1).slice(2, 4), ['volume', 'create']);
        const names = readdirSync(archives);
        assert.equal(names.length, 1);
        if (attempt) assert.equal(names[0], previous);
        previous = names[0];
        assert.ok(run.calls.at(-1).includes('com.doshka.local.recovery=' + path.parse(previous).name));
    }
    const blocked = local.run('setup', { setup: {}, args: ['--provision-only'] });
    assert.match(blocked.stderr, /Recovery pending/);
});
