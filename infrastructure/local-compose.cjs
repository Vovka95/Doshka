const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { createInterface } = require('node:readline/promises');
const { parseEnv } = require('node:util');
const { doctor } = require('./local-doctor.cjs');

const root = resolve(__dirname, '..');
const project = 'infrastructure';
const base = 'infrastructure/docker-compose.yml';
const migration = 'infrastructure/docker-compose.migration.yml';
const envFile = resolve(__dirname, '.env');
const requiredSettings = [
    'FRONTEND_PORT',
    'PORT',
    'DATABASE_PORT',
    'DATABASE_NAME',
    'DATABASE_USERNAME',
    'DATABASE_PASSWORD',
    'PGADMIN_PORT',
    'PGADMIN_EMAIL',
    'PGADMIN_PASSWORD',
];
const volumeNames = ['db_data', 'pgadmin_data'];
const confirmation = `remove ${volumeNames.map((name) => project + '_' + name).join(' and ')}`;
const commands = new Map([
    ['build', ['build']],
    ['build:no-cache', ['build', '--no-cache']],
    ['dev', ['up', '-d']],
    ['db:start', ['up', '-d', 'database']],
    ['stop', ['down']],
    ['logs', ['logs', '-f']],
    ['ps', ['ps']],
    ['webApi', ['exec', 'doshka_web_api', 'sh']],
    ['webClient', ['exec', 'doshka_web_client', 'sh']],
    ['db', ['exec', 'database', 'sh', '-ec', 'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"']],
    ['pgAdmin', []],
    ['migration:run', ['run', '--rm', '--no-deps', '--build', 'migration']],
    ['maintenance:remove-volumes', ['down', '--volumes']],
]);

function loadSettings() {
    if (typeof parseEnv !== 'function') {
        throw new Error('Local Docker commands require Node.js with util.parseEnv support.');
    }

    let settings;
    try {
        settings = parseEnv(readFileSync(envFile, 'utf8'));
    } catch {
        throw new Error('Could not read infrastructure/.env. Use infrastructure/.env.example as the template.');
    }
    validateSettings(settings);
    return Object.fromEntries(requiredSettings.map((key) => [key, settings[key]]));
}

function validateSettings(settings) {
    for (const key of requiredSettings) {
        if (!settings[key]?.trim() || /^<.*>$/.test(settings[key])) {
            throw new Error(`Set ${key} in infrastructure/.env before using Local Docker commands.`);
        }
    }
    if (settings.DATABASE_NAME !== 'doshka_local' || settings.PORT !== '4000' || settings.FRONTEND_PORT !== '5173') {
        throw new Error('Local Docker commands require doshka_local and the approved API and frontend ports 4000 and 5173.');
    }
    const ports = ['PORT', 'FRONTEND_PORT', 'DATABASE_PORT', 'PGADMIN_PORT'].map((key) => settings[key]);
    if (ports.some((port) => !/^[1-9][0-9]{0,4}$/.test(port) || Number(port) > 65535)
        || new Set(ports).size !== ports.length) {
        throw new Error('Local Docker host ports must be distinct integers from 1 to 65535.');
    }
}

function run(executable, args, env, capture = false) {
    const result = spawnSync(executable, args, {
        cwd: root,
        env,
        encoding: 'utf8',
        stdio: capture ? ['ignore', 'pipe', 'ignore'] : 'inherit',
    });
    if (result.error || result.status === null || (capture && result.status !== 0)) {
        throw new Error(`Could not complete the requested ${executable} operation.`);
    }
    return capture ? result.stdout.trim() : result.status;
}

async function confirmRemoval(context) {
    if (!process.stdin.isTTY || !process.stderr.isTTY) {
        throw new Error('Volume removal requires an interactive terminal.');
    }
    const terminal = createInterface({ input: process.stdin, output: process.stderr });
    try {
        console.error(`Docker context: ${context}. Compose project: ${project}.`);
        const answer = await terminal.question(`This permanently deletes PostgreSQL and pgAdmin data. Type "${confirmation}" to continue: `);
        if (answer !== confirmation) {
            throw new Error('Volume removal cancelled.');
        }
    } finally {
        terminal.close();
    }
}

function validateOverrides() {
    for (const [key, value] of Object.entries(process.env)) {
        if (key.startsWith('COMPOSE_') || key === 'DOCKER_HOST' || requiredSettings.includes(key)) {
            throw new Error(`Unset ${key}. Local Docker target settings are managed by this command.`);
        }
        if (value !== 'local' && ['APP_ENV', 'VITE_APP_ENV'].includes(key)) {
            throw new Error(`Unset ${key} or set it to local before using Local Docker commands.`);
        }
    }
}

function localContext(queryDocker) {
    const context = queryDocker(['context', 'show']);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(context)) {
        throw new Error('Could not identify the Docker context.');
    }
    const endpoint = queryDocker(['context', 'inspect', context, '--format', '{{.Endpoints.docker.Host}}']);
    if (!endpoint.startsWith('unix:///') || !endpoint.endsWith('.sock')) {
        throw new Error('Local Docker commands require a Docker context with a local Unix socket.');
    }
    return context;
}

async function main() {
    const [command, ...args] = process.argv.slice(2);
    if ((!commands.has(command) && command !== 'doctor') || args.length) {
        throw new Error('Select a supported Local Docker command without additional arguments.');
    }
    validateOverrides();
    if (command === 'doctor') {
        return doctor({ root, project, volumeNames, envFile, validateSettings, localContext });
    }

    const settings = loadSettings();
    const env = { ...process.env, ...settings };
    if (command !== 'migration:run') {
        delete env.MIGRATION_DATABASE_URL;
    }
    const context = localContext((args) => run('docker', args, env, true));

    if (command === 'pgAdmin') {
        return run('open', [`http://localhost:${settings.PGADMIN_PORT}`], env);
    }
    if (command === 'maintenance:remove-volumes') {
        await confirmRemoval(context);
    }
    const files = command === 'migration:run' ? [base, migration] : [base];
    return run('docker', [
        '--context', context,
        'compose', '--project-name', project, '--env-file', '/dev/null',
        ...files.flatMap((file) => ['-f', file]),
        ...commands.get(command),
    ], env);
}

main().then((status) => {
    process.exitCode = status;
}).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
