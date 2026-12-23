const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { scripts } = require('../../package.json');

function fixture(t) {
    const directory = mkdtempSync(path.join(tmpdir(), 'doshka-local-compose-'));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const runner = path.join(directory, 'local-compose.cjs');
    const envFile = path.join(directory, '.env');
    const callsFile = path.join(directory, 'calls.jsonl');
    const settings = [
        'FRONTEND_PORT=5173',
        'PORT=4000',
        'DATABASE_PORT=15432',
        'DATABASE_NAME=doshka_local',
        'DATABASE_USERNAME=synthetic_admin',
        'DATABASE_PASSWORD=synthetic_password',
        'PGADMIN_PORT=15050',
        'PGADMIN_EMAIL=admin@example.invalid',
        'PGADMIN_PASSWORD=synthetic_pgadmin_password',
    ].join('\n');
    copyFileSync(path.join(__dirname, '..', 'local-compose.cjs'), runner);
    writeFileSync(envFile, settings);
    writeFileSync(path.join(directory, 'docker'), `#!${process.execPath}
const { appendFileSync } = require('node:fs');
const args = process.argv.slice(2);
appendFileSync(process.env.CALLS_FILE, JSON.stringify(args) + '\\n');
if (args[0] === 'context') {
    console.log(args[1] === 'show' ? 'fixture' : process.env.FIXTURE_ENDPOINT);
} else {
    console.log(process.env.MIGRATION_DATABASE_URL ? 'migration binding supplied' : 'no migration binding');
}
`, { mode: 0o700 });
    const fakeTerminal = path.join(directory, 'fake-terminal.cjs');
    writeFileSync(fakeTerminal, `
Object.defineProperty(process.stdin, 'isTTY', { value: true });
Object.defineProperty(process.stderr, 'isTTY', { value: true });
require('node:readline/promises').createInterface = () => ({
    question: async (prompt) => {
        console.error(prompt);
        return process.env.FIXTURE_ANSWER;
    },
    close() {},
});
`);
    return {
        run(command, { endpoint = 'unix:///fixture/docker.sock', answer, env = {}, args = [] } = {}) {
            writeFileSync(callsFile, '');
            const result = spawnSync(process.execPath, [
                ...(answer === undefined ? [] : ['--require', fakeTerminal]),
                runner,
                command,
                ...args,
            ], {
                cwd: tmpdir(),
                encoding: 'utf8',
                env: { PATH: directory, CALLS_FILE: callsFile, FIXTURE_ENDPOINT: endpoint, FIXTURE_ANSWER: answer, ...env },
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
    };
}

const compose = [
    '--context', 'fixture', 'compose', '--project-name', 'infrastructure', '--env-file', '/dev/null',
    '-f', 'infrastructure/docker-compose.yml',
];

test('public startup, shutdown, and database commands use fixed Local arguments', (t) => {
    const local = fixture(t);
    const operations = {
        dev: ['up', '-d'],
        stop: ['down'],
        ps: ['ps'],
        'db:start': ['up', '-d', 'database'],
        db: ['exec', 'database', 'sh', '-ec', 'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'],
    };
    for (const [command, expected] of Object.entries(operations)) {
        assert.equal(scripts[`docker:${command}`], `node infrastructure/local-compose.cjs ${command}`);
        const result = local.run(command, { env: { MIGRATION_DATABASE_URL: 'synthetic-secret' } });
        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(result.calls.at(-1), [...compose, ...expected]);
        assert.match(result.stdout, /no migration binding/);
    }
    assert.equal(scripts['docker:reset'], undefined);
    assert.equal(scripts['docker:stop:volumes'], undefined);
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
