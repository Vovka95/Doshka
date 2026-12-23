const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const frontend = path.resolve(__dirname, '..');
const publicOrigin = 'https://api.doshka.invalid';
const processMarker = 'synthetic-private-process-artifact-marker';
const dotenvMarkers = {
    '.env': 'synthetic-private-base-dotenv-marker',
    '.env.local': 'synthetic-private-local-dotenv-marker',
    '.env.production': 'synthetic-private-mode-dotenv-marker',
    '.env.production.local': 'synthetic-private-mode-local-dotenv-marker',
    '.env.frontend': 'synthetic-private-frontend-dotenv-marker',
};
const rejectedMarker = 'synthetic-rejected-vite-artifact-marker';
const privateMarkers = [processMarker, ...Object.values(dotenvMarkers), rejectedMarker];

function stageFrontend(checkout) {
    const tracked = spawnSync('git', ['ls-files', '-z', '--', 'config', 'public', 'src'], {
        cwd: frontend,
        encoding: 'utf8',
    });
    assert.ok(tracked.status === 0, 'Could not list tracked Frontend inputs');
    const files = [
        'package.json', 'index.html', 'tailwind.config.ts', 'vite.config.ts',
        'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json',
        'tsconfig.config-tests.json', 'test/public-config.test.ts',
        ...tracked.stdout.split('\0').filter((file) =>
            /\.(ts|tsx|css|svg)$/.test(file) &&
            file.split('/').every((part) => !part.startsWith('.')),
        ),
    ];
    for (const file of files) {
        const target = path.join(checkout, file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(path.join(frontend, file), target, fs.constants.COPYFILE_EXCL);
    }
}

function artifactFiles(directory) {
    return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) return artifactFiles(file);
        assert.ok(entry.isFile(), 'Unexpected non-file entry in build output');
        return [file];
    });
}

function assertNoPrivateMarkers(buffer, description) {
    assert.ok(privateMarkers.every((marker) => !buffer.includes(marker)), description);
}

test('Frontend build emits approved configuration and excludes synthetic credentials', (t) => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'frontend-artifact-boundary-'));
    t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
    const checkout = path.join(temp, 'webClient');
    stageFrontend(checkout);

    // Reuse installed packages. Keep npm state, Vite caches and TS build output in the fixture.
    fs.symlinkSync(path.resolve(frontend, '../node_modules'), path.join(temp, 'node_modules'), 'dir');
    fs.mkdirSync(path.join(checkout, 'node_modules'));
    for (const dependency of ['@types', 'undici-types']) {
        const installed = path.join(frontend, 'node_modules', dependency);
        if (fs.existsSync(installed)) {
            fs.symlinkSync(installed, path.join(checkout, 'node_modules', dependency), 'dir');
        }
    }

    const environment = {
        PATH: process.env.PATH,
        HOME: temp,
        TMPDIR: temp,
        VITE_APP_ENV: 'test',
        VITE_API_URL: publicOrigin,
        DATABASE_URL: processMarker,
    };
    const npm = (script, extra = {}) => spawnSync('npm', ['run', script], {
        cwd: checkout,
        env: { ...environment, ...extra },
        encoding: 'utf8',
        timeout: 120_000,
    });

    for (const [file, value] of Object.entries(dotenvMarkers)) {
        const key = 'VITE_DOTENV_' + file.toUpperCase().replaceAll(/[^A-Z]/g, '_');
        fs.writeFileSync(path.join(checkout, file), key + '=' + value + '\n', { flag: 'wx' });
    }

    // Materialize the complete Vite env object so a prefix-exposure regression cannot hide
    // behind the app's current lack of references or the bundler's dead-code elimination.
    fs.writeFileSync(path.join(checkout, 'src/artifact-boundary-probe.js'),
        'document.documentElement.dataset.artifactBoundaryProbe = JSON.stringify(import.meta.env);\n',
        { flag: 'wx' });
    const html = path.join(checkout, 'index.html');
    const index = fs.readFileSync(html, 'utf8');
    assert.ok(index.includes('</body>'), 'Missing body for the test-only Vite module');
    fs.writeFileSync(html, index.replace('</body>',
        '<script type="module" src="/src/artifact-boundary-probe.js"></script>\n    </body>'));

    const config = npm('test:config');
    assert.ok(config.status === 0, 'Frontend configuration suite failed in the isolated fixture');
    const accepted = npm('build');
    assertNoPrivateMarkers((accepted.stdout ?? '') + (accepted.stderr ?? ''),
        'The successful build printed a synthetic private value');
    assert.ok(accepted.status === 0, 'Frontend build failed with approved Test inputs');

    const dist = path.join(checkout, 'dist');
    const output = artifactFiles(dist);
    assert.ok(output.includes(path.join(dist, 'index.html')), 'Missing built HTML entry point');
    let hasPublicOrigin = false;
    let hasExposureProbe = false;
    for (const file of output) {
        const contents = fs.readFileSync(file);
        assertNoPrivateMarkers(contents, 'A built artifact contains a synthetic private value');
        if (path.extname(file) === '.js') {
            hasPublicOrigin ||= contents.includes(publicOrigin);
            hasExposureProbe ||= contents.includes('artifactBoundaryProbe');
        }
    }
    assert.ok(hasPublicOrigin, 'Built JavaScript is missing the approved public API origin');
    assert.ok(hasExposureProbe, 'Built JavaScript is missing the environment exposure probe');
    fs.renameSync(dist, path.join(temp, 'accepted-dist'));

    const rejected = npm('build', { VITE_UNEXPECTED: rejectedMarker });
    const diagnostic = (rejected.stdout ?? '') + (rejected.stderr ?? '');
    assertNoPrivateMarkers(diagnostic, 'The rejected build printed a synthetic private value');
    assert.ok(Number.isInteger(rejected.status) && rejected.status > 0,
        'Build must reject an unexpected VITE_ input');
    assert.ok(diagnostic.includes('Unexpected public configuration key'),
        'Build must reject the public input with the expected safe diagnostic');
    assert.ok(!fs.existsSync(dist), 'Rejected build published a fresh output directory');
});
