const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { test } = require('node:test');
const { scripts } = require('../../package.json');

const root = path.resolve(__dirname, '../..');
const base = 'infrastructure/docker-compose.yml';
const manual = 'infrastructure/docker-compose.manual.yml';
const overlay = 'infrastructure/docker-compose.migration.yml';
const canary = 'synthetic-migration-credential';

function composeConfig(files, profiles = [], credential, scoped = {}) {
    const output = execFileSync(
        'docker',
        [
            'compose',
            '--env-file',
            '/dev/null',
            '--project-name',
            'migration-config-test',
            ...files.flatMap((file) => ['-f', file]),
            ...profiles.flatMap((profile) => ['--profile', profile]),
            'config',
            '--format',
            'json',
        ],
        {
            cwd: root,
            encoding: 'utf8',
            env: {
                PATH: process.env.PATH,
                HOME: process.env.HOME,
                FRONTEND_PORT: '5173',
                PORT: '4000',
                DATABASE_PORT: '5432',
                DATABASE_NAME: 'doshka_local',
                DATABASE_USERNAME: 'synthetic_admin',
                DATABASE_PASSWORD: 'synthetic_database_password',
                PGADMIN_PORT: '5050',
                PGADMIN_EMAIL: 'admin@example.invalid',
                PGADMIN_PASSWORD: 'synthetic_pgadmin_password',
                ...(credential && { MIGRATION_DATABASE_URL: credential }),
                ...scoped,
            },
        },
    );
    assert.equal(output.includes(canary), false);
    return JSON.parse(output);
}

test('ordinary startup uses the base config and never includes Migration', () => {
    assert.equal(scripts['docker:dev'], 'node infrastructure/local-compose.cjs dev');
    const { services, secrets, volumes } = composeConfig([base, manual], ['*'], canary);
    assert.deepEqual(Object.keys(services).sort(), [
        'database',
        'doshka_web_api',
        'doshka_web_client',
        'pgadmin',
    ]);
    assert.equal(secrets?.migration_database_url, undefined);
    for (const service of Object.values(services)) {
        assert.equal(service.environment?.MIGRATION_DATABASE_URL, undefined);
        assert.equal(service.container_name, undefined);
        for (const port of service.ports) {
            assert.equal(port.host_ip, '127.0.0.1');
        }
    }
    assert.deepEqual(Object.keys(volumes).sort(), ['db_data', 'pgadmin_data']);
    assert.equal(services.database.environment.POSTGRES_PASSWORD, 'synthetic_database_password');
    assert.equal(services.pgadmin.environment.PGADMIN_DEFAULT_PASSWORD, 'synthetic_pgadmin_password');
    assert.ok(services.pgadmin.volumes.some(({ target }) => target === '/pgadmin4/pgpass'));
    assert.equal(services.doshka_web_api.environment.DOSHKA_MANAGED_RUNTIME, undefined);
    assert.equal(composeConfig([base, overlay]).services.migration, undefined);
});

test('the managed batch overlay selects the exact image and keeps the credential out of the rendered model', () => {
    const image = 'sha256:' + 'a'.repeat(64);
    const scope = JSON.stringify({ image, pending: ['InitSchema1772654285985'] });
    const { services, secrets } = composeConfig(
        [base, overlay, 'infrastructure/docker-compose.initial-migration.yml'],
        ['migration'],
        canary,
        {
            DOSHKA_LOCAL_INSTALLATION_ID: '11111111-1111-4111-8111-111111111111',
            DOSHKA_LOCAL_MIGRATION_IMAGE: image,
            DOSHKA_LOCAL_MIGRATION_SCOPE: scope,
        },
    );
    assert.equal(services.migration.image, image);
    assert.equal(services.migration.environment.DOSHKA_LOCAL_MIGRATION_SCOPE, scope);
    assert.match(services.migration.command.at(-1), /migration-cli\.js --approved-local-batch/);
    assert.equal(services.doshka_web_api.environment.DOSHKA_LOCAL_MIGRATION_SCOPE, undefined);
    assert.equal(services.doshka_web_client.environment.DOSHKA_LOCAL_MIGRATION_SCOPE, undefined);
    assert.equal(secrets.migration_database_url.environment, 'MIGRATION_DATABASE_URL');
});

test('the explicit command selects a one-shot service with its own credential', () => {
    assert.equal(
        scripts['docker:migration:run'],
        'node infrastructure/local-compose.cjs migration:run',
    );
    assert.equal(scripts['docker:migration:generate'], undefined);
    const { services, secrets } = composeConfig(
        [base, manual, overlay],
        ['migration'],
        canary,
    );
    const migration = services.migration;
    assert.equal(
        secrets.migration_database_url.environment,
        'MIGRATION_DATABASE_URL',
    );
    assert.deepEqual(
        migration.secrets.map(({ source }) => source),
        ['migration_database_url'],
    );
    assert.equal(services.doshka_web_api.secrets, undefined);
    assert.deepEqual(migration.environment, {
        APP_ENV: 'local',
        NODE_ENV: 'development',
        DATABASE_SSL: 'false',
    });
    assert.equal(migration.volumes, undefined);
    assert.equal(migration.depends_on, undefined);
    assert.equal(migration.ports, undefined);
    assert.equal(migration.restart, undefined);
    assert.match(
        migration.command.at(-1),
        /exec node dist\/infrastructure\/config\/migration-cli\.js/,
    );
    assert.match(
        migration.command.at(-1),
        /cat \/run\/secrets\/migration_database_url/,
    );
    assert.equal(
        migration.build.dockerfile,
        services.doshka_web_api.build.dockerfile,
    );
    assert.equal(migration.build.target, services.doshka_web_api.build.target);
});
