const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createGunzip } = require('node:zlib');

const repository = path.resolve(__dirname, '../..');
const composeFile = 'infrastructure/docker-compose.yml';
const workspaces = ['webApi', 'webClient'];
const marker = 'synthetic-doshka-build-boundary-marker';
const composeInputs = [
    'PORT=4000',
    'FRONTEND_PORT=5173',
    'DATABASE_PORT=5432',
    'DATABASE_NAME=synthetic_db',
    'DATABASE_USERNAME=synthetic_user',
    'PGADMIN_PORT=5050',
    'PGADMIN_EMAIL=synthetic@example.invalid',
    'DATABASE_PASSWORD=' + marker,
    'PGADMIN_PASSWORD=' + marker,
];
const required = {
    webApi: [
        'webApi/package.json',
        'webApi/nest-cli.json',
        'webApi/tsconfig.json',
        'webApi/tsconfig.build.json',
        'webApi/src/main.ts',
        'webApi/src/infrastructure/email/templates/confirm-email.hbs',
        'webApi/src/infrastructure/email/templates/reset-password.hbs',
    ],
    webClient: [
        'webClient/package.json',
        'webClient/tsconfig.json',
        'webClient/tsconfig.app.json',
        'webClient/tsconfig.node.json',
        'webClient/index.html',
        'webClient/tailwind.config.ts',
        'webClient/vite.config.ts',
        'webClient/config/load-public-config.ts',
        'webClient/src/main.tsx',
        'webClient/public/logo.svg',
    ],
};
const rootInputs = ['package.json', 'package-lock.json'];
const blocked = [
    '.env',
    '.npmrc',
    '.git/config',
    '.aws/credentials',
    'infrastructure/.env',
    'infrastructure/pgadmin/pgpass',
    'webApi/.env.backend',
    'webApi/.env.migration',
    'webClient/.env.frontend',
    'webClient/public/private.p12',
    'webClient/public/private.key',
    'webApi/src/private.pem',
    'webApi/src/build-boundary.spec.ts',
    'webClient/tsconfig.config-tests.json',
    ...workspaces.flatMap((workspace) =>
        ['.env.dev', '.env.hidden/secret.ts', '.npmrc', '.npmrc.local/secret.ts',
            '.pgpass', 'pgpass/secret.ts', '.ssh/secret.ts', '.aws/secret.ts',
            '.docker/secret.ts', '.git/secret.ts', 'node_modules/secret.ts',
            'dist/secret.ts', '.tmp/secret.ts', 'coverage/secret.ts'].map(
            (file) => workspace + '/src/' + file,
        ),
    ),
];

function runCaptured(command, args, options, description, checkOutput) {
    const result = spawnSync(command, args, {
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
        timeout: 600_000,
        ...options,
    });
    checkOutput?.(result, description);
    if (result.status !== 0) {
        throw new Error(`${description} failed (${result.error?.code ?? result.signal ?? result.status})`);
    }
    return result;
}

function run(command, args, options, description) {
    return runCaptured(command, args, options, description).stdout;
}

function runBuild(command, args, options, description) {
    return runCaptured(command, args, options, description, (result, step) => {
        const affected = ['stdout', 'stderr'].filter((stream) => result[stream]?.includes(marker));
        if (affected.length > 0) {
            throw new Error(`${step}: synthetic credential detected in ${affected.join(' and ')}`);
        }
    });
}

test('Subprocess diagnostics detect synthetic credentials before handling exit status', () => {
    for (const stream of ['stdout', 'stderr']) {
        for (const status of [0, 1]) {
            const child = `process.${stream}.write(process.env.FIXTURE_MARKER); process.exitCode = ${status};`;
            assert.throws(
                () => runBuild(process.execPath, ['-e', child],
                    { env: { FIXTURE_MARKER: marker } }, 'Synthetic build step'),
                { message: `Synthetic build step: synthetic credential detected in ${stream}` },
            );
        }
    }
});

function assertInstallCacheHit({ stdout, stderr }, script) {
    const lines = (stdout + '\n' + stderr).split(/\r?\n/);
    const install = lines.find((line) => line.endsWith(` RUN npm run ${script}`));
    const vertex = install?.match(/^#\d+/)?.[0];
    assert.ok(vertex && lines.includes(`${vertex} CACHED`),
        `Expected BuildKit to reuse the ${script} dependency install step`);
}

function copyInput(staging, file) {
    const target = path.join(staging, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(repository, file), target, fs.constants.COPYFILE_EXCL);
}

function stageInputs(staging) {
    const tracked = run('git', ['ls-files', '-z', '--', 'webApi/src', 'webClient/src',
        'webClient/config', 'webClient/public'], { cwd: repository }, 'List tracked source inputs');
    // Copy application sources only. Private configuration is always synthetic.
    const sources = tracked.split('\0').filter((file) => {
        const parts = file.split('/').slice(2);
        return /\.(ts|tsx|css|svg|hbs)$/.test(file) &&
            parts.every((part) => !part.startsWith('.') && part !== 'pgpass');
    });
    const definitions = workspaces.flatMap((workspace) => {
        const file = `infrastructure/docker/${workspace}.Dockerfile`;
        return [file, file + '.dockerignore'];
    });
    for (const file of new Set([
        '.dockerignore', composeFile, ...rootInputs, ...definitions,
        ...Object.values(required).flat(), ...sources,
    ])) {
        copyInput(staging, file);
    }
    for (const file of blocked) {
        const target = path.join(staging, file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, marker, { flag: 'wx' });
    }
}

function verifyContext(dockerBuild, staging, temp, dockerfile, inputs, excluded) {
    const source = path.join(staging, dockerfile);
    const original = fs.existsSync(source) ? fs.readFileSync(source) : undefined;
    const output = fs.mkdtempSync(path.join(temp, 'context-'));
    try {
        fs.writeFileSync(source, 'FROM scratch\nCOPY . /\n');
        dockerBuild(['build', '--progress=plain', '--network=none', '--file', dockerfile,
            '--output', 'type=local,dest=' + output, '.'], `Export context with ${dockerfile}`);
        for (const file of inputs) {
            assert.ok(fs.existsSync(path.join(output, file)), `Required context input missing: ${file}`);
        }
        for (const file of excluded) {
            assert.ok(!fs.existsSync(path.join(output, file)), `Unexpected context input: ${file}`);
        }
    } finally {
        if (original) fs.writeFileSync(source, original);
        else fs.unlinkSync(source);
    }
}

async function verifyLayer(archive, layer, env) {
    const options = { cwd: archive, env };
    const entries = new Set(run('tar', ['-tf', layer], options, 'List saved layer').split('\n'));
    for (const file of blocked) {
        for (const prefix of ['', './', 'app/', './app/']) {
            assert.ok(!entries.has(prefix + file), `Excluded path found in an image layer: ${file}`);
        }
    }

    const descriptor = fs.openSync(layer, 'r');
    const signature = Buffer.alloc(2);
    try {
        fs.readSync(descriptor, signature, 0, signature.length, 0);
    } finally {
        fs.closeSync(descriptor);
    }
    const raw = fs.createReadStream(layer);
    const stream = signature.equals(Buffer.from([0x1f, 0x8b])) ? raw.pipe(createGunzip()) : raw;
    let tail = '';
    for await (const chunk of stream) {
        const text = tail + chunk.toString('latin1');
        assert.ok(!text.includes(marker), 'Synthetic credential found in an image layer');
        tail = text.slice(1 - marker.length);
    }
}

async function verifyImage(docker, temp, env, image, workspace) {
    const archive = fs.mkdtempSync(path.join(temp, 'image-'));
    const tarball = path.join(temp, image + '.tar');
    docker(['image', 'save', '--output', tarball, image], `Save ${workspace} image`);
    run('tar', ['-xf', tarball], { cwd: archive, env }, 'Unpack image archive');
    fs.unlinkSync(tarball);
    const [manifest] = JSON.parse(fs.readFileSync(path.join(archive, 'manifest.json'), 'utf8'));
    const config = fs.readFileSync(path.join(archive, manifest.Config), 'utf8');
    assert.ok(!config.includes(marker), 'Synthetic credential found in image config or history');
    const command = workspace === 'webApi' ? 'api:start:dev' : 'web:dev';
    assert.deepEqual(JSON.parse(config).config.Cmd, ['npm', 'run', command]);
    for (const layer of manifest.Layers) {
        await verifyLayer(archive, path.join(archive, layer), env);
    }

    const builtFiles = workspace === 'webApi'
        ? ['webApi/dist/main.js', 'webApi/dist/infrastructure/email/templates/confirm-email.hbs',
            'webApi/dist/infrastructure/email/templates/reset-password.hbs']
        : ['webClient/vite.config.ts', 'webClient/src/main.tsx', 'webClient/public/logo.svg',
            'node_modules/.bin/vite'];
    docker(['run', '--rm', '--network=none', '--entrypoint', 'node', image, '-e',
        'for (const file of process.argv.slice(1)) require("node:fs").accessSync(file)', ...builtFiles],
    `Check ${workspace} files in the final image`);
}

test('Compose build contexts and development images exclude local credentials', async (t) => {
    const socket = process.env.CONTAINER_BUILD_DOCKER_SOCKET;
    assert.ok(socket && path.isAbsolute(socket) && fs.statSync(socket).isSocket(),
        'Set CONTAINER_BUILD_DOCKER_SOCKET to the confirmed local Docker socket');
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'container-build-boundaries-'));
    t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
    const staging = fs.mkdtempSync(path.join(temp, 'checkout-'));
    const config = fs.mkdtempSync(path.join(temp, 'docker-'));
    const plugins = process.env.CONTAINER_BUILD_CLI_PLUGINS;
    if (plugins) {
        fs.writeFileSync(path.join(config, 'config.json'), JSON.stringify({ cliPluginsExtraDirs: [plugins] }));
    }
    const env = { PATH: process.env.PATH, HOME: temp, DOCKER_CONFIG: config, BUILDX_CONFIG: config };
    const dockerHost = ['--host', 'unix://' + socket];
    const docker = (args, description) =>
        run('docker', [...dockerHost, ...args], { cwd: staging, env }, description);
    const dockerBuild = (args, description) =>
        runBuild('docker', [...dockerHost, ...args], { cwd: staging, env }, description);

    stageInputs(staging);
    const envFile = path.join(temp, 'compose.env');
    fs.writeFileSync(envFile, composeInputs.join('\n') + '\n');
    const project = 'build-boundaries-' + randomUUID();
    const compose = ['compose', '--env-file', envFile, '-f', composeFile, '-p', project];
    const { services } = JSON.parse(docker([...compose, 'config', '--format', 'json'], 'Resolve Compose'));
    assert.deepEqual(Object.keys(services).filter((service) => services[service].build).sort(),
        ['doshka_web_api', 'doshka_web_client']);

    for (const [workspace, service] of Object.entries({
        webApi: 'doshka_web_api', webClient: 'doshka_web_client',
    })) {
        const { build } = services[service];
        const dockerfile = `infrastructure/docker/${workspace}.Dockerfile`;
        assert.deepEqual({ ...build, context: fs.realpathSync(build.context),
            dockerfile: path.normalize(build.dockerfile) },
        { context: fs.realpathSync(staging), dockerfile, target: 'development' });
        assert.ok(fs.readdirSync(path.join(staging, path.dirname(dockerfile))).includes(path.basename(dockerfile)));
        const sibling = workspaces.find((name) => name !== workspace);
        verifyContext(dockerBuild, staging, temp, dockerfile, [...rootInputs, ...required[workspace]],
            [...blocked, ...required[sibling]]);
    }
    verifyContext(dockerBuild, staging, temp, 'infrastructure/docker/context-probe.Dockerfile',
        [...rootInputs, ...Object.values(required).flat()], blocked);

    if (process.env.CONTAINER_BUILD_PROBE_ONLY === '1') {
        t.diagnostic('Context probes passed. Compose image builds and layer inspection were skipped.');
        return;
    }

    const build = [...compose, '--progress=plain', 'build'];
    dockerBuild([...build, '--no-cache'], 'Build both Compose development images without cache');
    const images = [project + '-doshka_web_api', project + '-doshka_web_client'];
    t.diagnostic('Synthetic image tags: ' + images.join(', '));
    for (const [index, image] of images.entries()) {
        await verifyImage(docker, temp, env, image, workspaces[index]);
    }
    t.diagnostic('Both no-cache images passed config, layer and file inspection.');

    for (const [index, service] of ['doshka_web_api', 'doshka_web_client'].entries()) {
        const script = index === 0 ? 'api:ci' : 'web:ci';
        const diagnostics = dockerBuild([...build, service], `Rebuild ${service} with cache enabled`);
        assertInstallCacheHit(diagnostics, script);
        await verifyImage(docker, temp, env, images[index], workspaces[index]);
        t.diagnostic(`${service} reused its dependency install and passed config, layer and file inspection.`);
    }
});
