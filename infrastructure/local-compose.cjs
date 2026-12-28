const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { createInterface } = require('node:readline/promises');
const { parseEnv } = require('node:util');
const { doctor } = require('./local-doctor.cjs');
const { provisionLocal } = require('./local-provision.cjs');
const { manageSchema } = require('./local-initial-schema.cjs');
const { installationKey, reservedBindings, prepareManaged, validateManagedSettings } = require('./local-managed-config.cjs');

const root = resolve(__dirname, '..');
const project = 'infrastructure';
const base = 'infrastructure/docker-compose.yml';
const manual = 'infrastructure/docker-compose.manual.yml';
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
    if (Object.hasOwn(settings, installationKey)) {
        return settings;
    }
    return Object.fromEntries(requiredSettings.map((key) => [key, settings[key]]));
}

function validateSettings(settings) {
    if (Object.hasOwn(settings, installationKey)) {
        validateManagedSettings(settings);
        return;
    }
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
        ...(capture && { timeout: 5000 }),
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
        if (key.startsWith('COMPOSE_') || key === 'DOCKER_HOST' || requiredSettings.includes(key) || reservedBindings.includes(key)) {
            throw new Error(`Unset ${key}. Local Docker target settings are managed by this command.`);
        }
        if (value !== 'local' && ['APP_ENV', 'VITE_APP_ENV'].includes(key)) {
            throw new Error(`Unset ${key} or set it to local before using Local Docker commands.`);
        }
    }
}

function localContextDetails(queryDocker) {
    const context = queryDocker(['context', 'show']);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(context)) {
        throw new Error('Could not identify the Docker context.');
    }
    const endpoint = queryDocker(['context', 'inspect', context, '--format', '{{.Endpoints.docker.Host}}']);
    if (!endpoint.startsWith('unix:///') || !endpoint.endsWith('.sock')) {
        throw new Error('Local Docker commands require a Docker context with a local Unix socket.');
    }
    return { context, endpoint };
}

function localContext(queryDocker) {
    return localContextDetails(queryDocker).context;
}

function dockerEnvironment() {
    return Object.fromEntries(
        ['PATH', 'HOME', 'DOCKER_CONFIG', 'DOCKER_CONTEXT', 'XDG_CONFIG_HOME', 'XDG_RUNTIME_DIR']
            .filter((key) => process.env[key] !== undefined)
            .map((key) => [key, process.env[key]]),
    );
}

function setupTarget(env) {
    if (typeof parseEnv !== 'function') {
        throw new Error('Local Docker commands require Node.js with util.parseEnv support.');
    }
    const { context, endpoint } = localContextDetails((args) => run('docker', args, env, true));
    const query = (args) => run('docker', ['--context', context, ...args], env, true);
    query(['compose', 'version', '--short']);
    const [daemon, os] = query(['info', '--format', '{{.ID}}|{{.OSType}}']).split('|');
    if (!/^[\w:-]+$/.test(daemon) || os !== 'linux') {
        throw new Error('Could not verify a Linux Docker daemon identity for managed Local configuration.');
    }
    return { context, endpoint, daemon };
}

function setupConfiguration(report = true) {
    const env = dockerEnvironment();
    const { context, daemon } = setupTarget(env);
    const query = (args) => run('docker', ['--context', context, ...args], env, true);
    prepareManaged({
        root, envFile, daemon, project,
        checkFresh() {
            const volumes = query(['volume', 'ls', '--format', '{{.Name}}']).split('\n');
            const containers = query(['ps', '-aq', '--filter', `label=com.docker.compose.project=${project}`]);
            const networks = query(['network', 'ls', '-q', '--filter', `label=com.docker.compose.project=${project}`]);
            if ([...volumeNames, 'mailpit_data'].some((volume) => volumes.includes(project + '_' + volume)) || containers || networks) {
                throw new Error('Existing Local project resources were found. Managed setup does not adopt existing installations.');
            }
        },
    });
    if (report) {
        console.log('Managed Local configuration prepared. PostgreSQL provisioning and schema preparation are still required.');
    }
    return 0;
}

function managedOperation(action) {
    const env = dockerEnvironment();
    return manageSchema({ root, envFile, project, env, readTarget: () => setupTarget(env) }, action);
}

async function main() {
    const [command, ...args] = process.argv.slice(2);
    if (command === 'setup') {
        validateOverrides();
        if (args.length === 0) {
            setupConfiguration(false);
            return managedOperation('setup');
        }
        if (args.length === 1 && args[0] === '--provision-only') {
            const env = dockerEnvironment();
            return provisionLocal({ root, envFile, project, env, readTarget: () => setupTarget(env) });
        }
        if (args.length !== 1 || args[0] !== '--config-only') {
            throw new Error('Use npm run docker:setup, or select --config-only or --provision-only.');
        }
        return setupConfiguration();
    }
    if ((!commands.has(command) && command !== 'doctor' && command !== 'reset') || args.length) {
        throw new Error('Select a supported Local Docker command without additional arguments.');
    }
    validateOverrides();
    if (command === 'doctor') {
        return doctor({ root, project, volumeNames, envFile, validateSettings, localContext });
    }

    const settings = loadSettings();
    const managed = Object.hasOwn(settings, installationKey);
    if (command === 'reset') {
        if (!managed) throw new Error('docker:reset requires a verified Managed Local installation.');
        if (!process.stdin.isTTY || !process.stderr.isTTY) {
            throw new Error('Local reset requires explicit confirmation in an interactive terminal.');
        }
        return managedOperation(command);
    }
    if (managed && ['dev', 'stop', 'migration:run'].includes(command)) {
        return managedOperation(command);
    }
    if (managed && !['build', 'build:no-cache', 'ps', 'logs'].includes(command)) {
        throw new Error(`docker:${command} is available only for manually configured Local installations. Managed setup does not enable this command.`);
    }
    const env = { ...(managed ? dockerEnvironment() : process.env), ...settings };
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
    const files = managed ? [base] : [base, manual];
    if (managed && ['ps', 'logs'].includes(command)) {
        files.push('infrastructure/docker-compose.managed.yml');
    }
    if (command === 'migration:run') {
        files.push(migration);
    }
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
