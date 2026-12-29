const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { isIPv4 } = require('node:net');
const { constants: { signals } } = require('node:os');
const { join, posix } = require('node:path');
const { createInterface } = require('node:readline/promises');
const { setTimeout: delay } = require('node:timers/promises');
const { withProvisioningRecord } = require('./local-managed-config.cjs');

const label = 'com.doshka.local.installation';
const recoveryLabel = 'com.doshka.local.recovery';
const databaseRole = 'doshka_runtime';
const migrationRole = 'doshka_migration';
const composeFiles = ['infrastructure/docker-compose.yml', 'infrastructure/docker-compose.managed.yml'];
const terminalStates = ['created', 'exited', 'running'];
const preflightFailure = 'Local resources could not be verified. Keep all volumes and use the operator recovery procedure.';

// Treat child output as untrusted. Only fixed descriptions may leave this boundary.
const composeFailures = [
    [/unknown (?:shorthand )?flag:|flag provided but not defined:/i, 'Unsupported Compose argument.'],
    [/network [^\r\n]{1,512}has active endpoints/i, 'Active endpoints prevented network removal.'],
    [/no such image:|pull access denied|pull policy|image [^\r\n]{1,512}not found/i, 'Image unavailable or pull denied.'],
    [/cannot create secret|failed to (?:create|inject|mount) secret|secret [^\r\n]{1,512}(?:not found|is missing)/i, 'Secret delivery failed.'],
];

function composeFailure({ error, status, signal, stderr }) {
    const details = [];
    if (Number.isInteger(status)) details.push(`Exit status ${status}.`);
    if (Object.hasOwn(signals, signal)) details.push(`Signal ${signal}.`);
    if (error?.code === 'ETIMEDOUT') details.push('Compose timed out.');
    else if (error?.code === 'ENOBUFS') details.push('Compose output exceeded the buffer limit.');
    else if (!error) {
        const match = composeFailures.find(([pattern]) => pattern.test(stderr ?? ''));
        if (match) details.push(match[1]);
    }
    return details.join(' ');
}

function pgAdminPreset(admin, database) {
    return JSON.stringify({ Servers: { 1: {
        Name: 'doshka_db',
        Group: 'Servers',
        Host: 'database',
        Port: 5432,
        MaintenanceDB: database,
        Username: admin,
        SSLMode: 'disable',
    } } });
}

// Compose injects these files at service start. Recovery must address the
// inspected container by ID, so stream the same two regular files to docker cp.
function pgAdminFiles(password, preset) {
    function entry(name, content, uid, mode) {
        const data = Buffer.from(content);
        const header = Buffer.alloc(512);
        const octal = (offset, width, value) => header.write(value.toString(8).padStart(width - 1, '0'), offset);
        header.write(name);
        octal(100, 8, mode);
        octal(108, 8, uid);
        octal(116, 8, 0);
        octal(124, 12, data.length);
        octal(136, 12, 0);
        header.fill(32, 148, 156);
        header.write('0', 156);
        header.write('ustar', 257);
        header.write('00', 263);
        // USTAR checksum includes eight spaces in place of the checksum itself.
        header.write(header.reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, '0') + '\0 ', 148);
        return [header, data, Buffer.alloc((512 - data.length % 512) % 512)];
    }
    return Buffer.concat([
        ...entry('run/secrets/local_pgadmin_password', password, 5050, 0o400),
        ...entry('pgadmin4/local-servers.json', preset, 0, 0o444),
        Buffer.alloc(1024),
    ]);
}

async function approve(target, record, resources, inventory) {
    if (!process.stdin.isTTY || !process.stderr.isTTY) {
        throw new Error('Provisioning requires an interactive terminal and explicit operator confirmation.');
    }
    const phrase = `provision ${record.id}`;
    console.error(`Local target: ${target.context} (${target.endpoint}), daemon ${target.daemon}, project ${record.project}, database ${record.database}.`);
    console.error(`PostgreSQL cluster: ${inventory?.cluster ?? 'not yet identified'}; resources: ${resources.containers.database ? 'existing managed database' : 'database container absent'}, ${resources.containers.pgadmin ? 'existing managed pgAdmin' : 'pgAdmin container absent'}.`);
    console.error('Setup may initialize PostgreSQL and pgAdmin, create restricted roles and prepare uuid-ossp and grants. It will not apply application migrations.');
    const terminal = createInterface({ input: process.stdin, output: process.stderr });
    try {
        const answer = await terminal.question(`Type "${phrase}" to approve: `);
        if (answer !== phrase) throw new Error('Local provisioning cancelled.');
    } finally {
        terminal.close();
    }
}

// Docker volume metadata can survive replacement of its contents. Inspect the
// stopped cluster without invoking the PostgreSQL initialization entrypoint.
function verifyPinnedDatabase(ops, snapshot, cluster) {
    ops.assertTarget();
    ops.inspectCluster(cluster);
    ops.assertTarget();
    if (JSON.stringify(snapshot) !== JSON.stringify(ops.resources())) {
        throw new Error('Local resources changed during the readiness check.');
    }
}

async function provision(ops, managed) {
    const { target, resources, inventory, approve, ensure, apply, auth, ready, assertTarget } = ops;
    const { settings, record, intent, cluster } = managed;
    const initial = resources();
    const authorized = intent.read();
    const savedCluster = cluster.read();
    const [pinnedId, pinnedVolume, ...extra] = savedCluster?.split('\n') ?? [];
    let pinned = pinnedId;
    if ((authorized !== undefined && authorized !== record.id)
        || (savedCluster !== undefined && (!/^\d+$/.test(pinned) || !authorized
            || !pinnedVolume || pinnedVolume !== initial.volumes.db_data || extra.length))
        || (!authorized && initial.present)
        || (initial.containers.pgadmin && !pinned)) {
        throw new Error(preflightFailure);
    }

    function checkCluster(snapshot, status) {
        if (!snapshot.volumes.db_data || status.admin !== settings.DATABASE_USERNAME
            || status.state === 'unknown' || (pinned && status.cluster !== pinned)
            || (pinnedVolume && snapshot.volumes.db_data !== pinnedVolume)
            || (!pinned && status.state !== 'fresh')) {
            throw new Error('Local PostgreSQL identity or catalog state is unexpected. No repair was attempted.');
        }
    }

    let status;
    if (initial.containers.database?.state === 'running') {
        status = await inventory(initial);
        checkCluster(initial, status);
        if (status.state === 'provisioned') await auth(initial);
        if (status.state === 'provisioned' && initial.containers.pgadmin?.state === 'running') {
            await ready(initial);
            return;
        }
    }

    await approve(target, record, initial, status);
    assertTarget();
    if (JSON.stringify(resources()) !== JSON.stringify(initial)) {
        throw new Error('Local resources changed after confirmation. Review the new state and rerun setup.');
    }
    if (!authorized) intent.write(record.id);

    const startDatabase = initial.containers.database?.state !== 'running';
    if (startDatabase) {
        if (pinned) verifyPinnedDatabase(ops, initial, pinned);
        console.log('Starting managed Local PostgreSQL only.');
        ensure('database', initial.containers.database, status?.admin);
    }
    const priorStatus = status;
    status = await inventory(resources(), startDatabase);
    const database = resources();
    checkCluster(database, status);
    if (priorStatus && JSON.stringify(status) !== JSON.stringify(priorStatus)) {
        throw new Error('Local PostgreSQL changed after confirmation. Review the new state and rerun setup.');
    }
    if (status.state === 'fresh' && database.containers.pgadmin) throw new Error(preflightFailure);
    if (!pinned) {
        cluster.write(status.cluster + '\n' + database.volumes.db_data);
        pinned = status.cluster;
    }
    if (status.state === 'fresh') {
        assertTarget();
        const current = resources();
        if (JSON.stringify(current) !== JSON.stringify(database)) {
            throw new Error('Local resources changed before provisioning. Review the new state and rerun setup.');
        }
        console.log('Preparing restricted PostgreSQL roles, extension, and grants.');
        apply(database, status);
        status = await inventory(database);
        checkCluster(database, status);
    }
    if (status.state !== 'provisioned') throw new Error('Local PostgreSQL prerequisites could not be verified.');
    await auth(database);

    if (database.containers.pgadmin?.state !== 'running') {
        assertTarget();
        if (JSON.stringify(resources()) !== JSON.stringify(database)) {
            throw new Error('Local resources changed before pgAdmin startup. Review the new state and rerun setup.');
        }
        console.log('Starting managed Local pgAdmin without replacing saved registrations.');
        if (ops.startRecoveryPgAdmin) ops.startRecoveryPgAdmin(database, status.admin);
        else ensure('pgadmin', database.containers.pgadmin, status.admin);
    }
    await ready(resources());
}

function matchesVolume(identity, volume, project, installation) {
    const [created, ...labels] = identity.split('|');
    return /^\d{4}-\d{2}-\d{2}T/.test(created)
        && labels.join('|') === `local|${volume}|${project}|${installation}`;
}

function dockerProvisioning({ root, project, env, target, readTarget, allowApplications = false }, { settings, record, verify }) {
    const endpointEnvironment = { ...env };
    delete endpointEnvironment.DOCKER_CONTEXT;
    const inventorySql = readFileSync(join(root, 'infrastructure/postgres/local-inventory.sql'), 'utf8');
    const grantSql = readFileSync(join(root, 'infrastructure/postgres/local-provision.sql'), 'utf8');
    const volumes = ['db_data', 'pgadmin_data', 'mailpit_data'];
    const networkName = project + '_default';
    const fail = (message) => new Error(message);
    function docker(args, message, { bindings = {}, input, timeout = 5000 } = {}) {
        const compose = args[0] === 'compose';
        const result = spawnSync('docker', ['--host', target.endpoint, ...args], {
            cwd: root,
            env: { ...endpointEnvironment, ...bindings },
            input,
            encoding: 'utf8',
            timeout,
            maxBuffer: 1024 * 1024,
            stdio: ['pipe', 'pipe', compose ? 'pipe' : 'ignore'],
        });
        if (result.error || result.status !== 0) {
            const detail = compose && composeFailure(result);
            throw fail(detail ? `${message} ${detail}` : message);
        }
        return result.stdout.trim();
    }
    const metadata = (args) => docker(args, preflightFailure);

    const imageId = (reference) => {
        const id = docker(['image', 'inspect', reference, '--format', '{{.Id}}'], 'The reviewed Local image is unavailable.');
        if (!/^sha256:[0-9a-f]{64}$/.test(id)) throw new Error('The Local image identity could not be verified.');
        return id;
    };

    function inspectCluster(cluster) {
        const control = docker([
            'run', '--rm', '--pull', 'never', '--network', 'none', '--user', 'postgres', '-e', 'LC_ALL=C',
            '--mount', `type=volume,source=${project}_db_data,target=/data,readonly,volume-nocopy`,
            '--entrypoint', 'sh', imageId('postgres:16'), '-ec',
            'test "$(cat /data/PG_VERSION)" = 16 && exec pg_controldata /data 2>&1',
        ], 'The existing PostgreSQL data directory could not be verified. It will not be initialized.');
        // pg_controldata can report a checksum warning alongside a readable ID.
        if (/warning:/i.test(control) || /^Database system identifier:[ \t]+(\d+)$/m.exec(control)?.[1] !== cluster) {
            throw new Error('PostgreSQL data directory identity changed. Local startup was blocked.');
        }
    }

    function resources({ pgAdminDelivery = false } = {}) {
        const expected = `${project}|${record.id}`;
        const installations = '{{index .Labels "com.docker.compose.project"}}|{{index .Labels "' + label + '"}}';
        const networkNames = metadata(['network', 'ls', '--format', '{{.Name}}']).split('\n');
        const network = networkNames.includes(networkName)
            ? metadata(['network', 'inspect', networkName, '--format', '{{.Id}}|' + installations])
            : undefined;
        if (network && !network.endsWith('|' + expected)) throw fail(preflightFailure);

        const volumeNames = metadata(['volume', 'ls', '--format', '{{.Name}}']).split('\n');
        const volumeInfo = Object.fromEntries(volumes.map((volume) => {
            const name = `${project}_${volume}`;
            if (!volumeNames.includes(name)) return [volume, undefined];
            const identity = metadata(['volume', 'inspect', name, '--format',
                '{{.CreatedAt}}|{{.Driver}}|{{index .Labels "com.docker.compose.volume"}}|' + installations]);
            if (!matchesVolume(identity, volume, project, record.id)) {
                throw fail(preflightFailure);
            }
            return [volume, identity];
        }));

        const containers = {};
        const fields = '{{.ID}}|{{.Names}}|{{.State}}|{{.Label "com.docker.compose.project"}}|{{.Label "com.docker.compose.service"}}|{{.Label "' + label + '"}}';
        const rows = metadata(['ps', '-a', '--no-trunc', '--format', fields]).split('\n').filter(Boolean);
        for (const [id, name, state, owner, service, installation] of rows.map((row) => row.split('|'))) {
            const app = ['doshka_web_api', 'doshka_web_client'].includes(service);
            if (owner !== project && !['database', 'pgadmin', 'mailpit', 'doshka_web_api', 'doshka_web_client']
                .some((role) => name === `${project}-${role}-1`)) continue;
            const volume = { database: 'db_data', pgadmin: 'pgadmin_data', mailpit: 'mailpit_data' }[service];
            const mountPath = { database: '/var/lib/postgresql/data', pgadmin: '/var/lib/pgadmin', mailpit: '/data' }[service];
            if (!(volume || (allowApplications && app)) || owner !== project || installation !== record.id || containers[service]
                || !/^[0-9a-f]{64}$/.test(id) || name !== `${project}-${service}-1`
                || !terminalStates.includes(state) || (volume && !volumeInfo[volume]) || !network) {
                throw fail(preflightFailure);
            }
            const image = metadata(['inspect', id, '--format', '{{.Config.Image}}']);
            const expectedImages = app ? [`${project}-${service}`, `${project}-${service}:latest`]
                : service === 'mailpit' ? ['axllent/mailpit:v1.35.1']
                : service === 'database' ? ['postgres:16'] : ['dpage/pgadmin4', 'dpage/pgadmin4:latest'];
            if (!expectedImages.includes(image)) throw fail(preflightFailure);
            const mounts = JSON.parse(metadata(['inspect', id, '--format', '{{json .Mounts}}']));
            const mounted = mounts.filter((mount) => mount.Destination === mountPath);
            if (volume && (mounted.length !== 1 || mounted[0].Type !== 'volume' || mounted[0].Name !== `${project}_${volume}`)) {
                throw fail(preflightFailure);
            }
            if (service === 'pgadmin') {
                // A child mount can redirect writes even when the data volume matches.
                // Include tmpfs targets configured separately from Docker's mount list.
                const tmpfs = metadata(['inspect', id, '--format',
                    '{{range $path, $_ := .HostConfig.Tmpfs}}{{println (json $path)}}{{end}}' +
                    '{{range .HostConfig.Mounts}}{{if eq .Type "tmpfs"}}{{println (json .Target)}}{{end}}{{end}}']);
                const others = mounts.filter(mount => mount !== mounted[0]);
                // Only the base read-only preset may accompany recovery storage.
                // A mount over a delivery path could redirect a credential write.
                if (pgAdminDelivery && (tmpfs || others.some(mount => mount.Type !== 'bind'
                    || mount.Destination !== '/pgadmin4/servers.json' || mount.RW !== false))) {
                    throw fail(preflightFailure);
                }
                const otherTargets = others.map(mount => mount.Destination);
                if (tmpfs) otherTargets.push(...tmpfs.split('\n').map(JSON.parse));
                for (const target of otherTargets) {
                    if (typeof target !== 'string' || !posix.isAbsolute(target)) throw fail(preflightFailure);
                    const path = posix.normalize(target);
                    if (path === mountPath || path.startsWith(mountPath + '/')) throw fail(preflightFailure);
                }
            }
            if (app && mounts.some((mount) => mount.Type === 'volume')) throw fail(preflightFailure);
            const networks = JSON.parse(metadata(['inspect', id, '--format', '{{json .NetworkSettings.Networks}}']));
            const attached = networks[networkName];
            const [port, expectedPort] = {
                database: ['5432/tcp', settings.DATABASE_PORT],
                mailpit: ['8025/tcp', '8025'],
                pgadmin: ['80/tcp', settings.PGADMIN_PORT],
                doshka_web_api: ['4000/tcp', settings.PORT],
                doshka_web_client: ['5173/tcp', settings.FRONTEND_PORT],
            }[service];
            const ports = JSON.parse(metadata(['inspect', id, '--format', '{{json .HostConfig.PortBindings}}']));
            const binding = ports?.[port];
            if (service === 'mailpit' && (mounts.length !== 1 || Object.keys(ports ?? {}).length !== 1)) {
                throw fail(preflightFailure);
            }
            if (Object.keys(networks).some((name) => name !== networkName)
                || (state === 'running' && (attached?.NetworkID !== network.split('|')[0] || !isIPv4(attached?.IPAddress ?? '')))
                || binding?.length !== 1 || binding[0].HostIp !== '127.0.0.1' || binding[0].HostPort !== expectedPort) {
                throw fail(preflightFailure);
            }
            containers[service] = { id, state, address: attached?.IPAddress };
        }
        return {
            network, volumes: volumeInfo, containers,
            present: Boolean(network || Object.values(volumeInfo).some(Boolean) || Object.keys(containers).length),
        };
    }

    function assertTarget() {
        if (JSON.stringify(readTarget()) !== JSON.stringify(target)) {
            throw fail('Docker context or daemon changed. Stop and verify the intended Local target.');
        }
        verify();
    }

    function psql(snapshot, user, password, sql, extraInput = '', variables = {}, timeout = 8000) {
        const container = snapshot.containers.database;
        if (!container || container.state !== 'running' || !isIPv4(container.address)) {
            throw fail('Managed PostgreSQL is not running on the verified Local network.');
        }
        const args = ['exec', '-i', container.id, 'sh', '-ec', [
            'set +x',
            'IFS= read -r PGPASSWORD',
            'export PGPASSWORD PGSSLMODE=disable PGCONNECT_TIMEOUT=3',
            'umask 077',
            'script=$(mktemp)',
            'trap \'rm -f "$script"\' EXIT',
            'printf "%s\\n" "$1" > "$script"',
            'shift',
            'psql -X -w -qAt -v ON_ERROR_STOP=1 -v ECHO=none -f "$script" "$@"',
        ].join('\n'), 'local-provision', sql, '-h', 'database', '-p', '5432', '-d', record.database, '-U', user,
        '-v', `local_admin=${settings.DATABASE_USERNAME}`, '-v', `local_address=${container.address}`,
        ...Object.entries(variables).flatMap(([key, value]) => ['-v', `${key}=${value}`])];
        return docker(args, 'A Local PostgreSQL check failed. Verify the target, credentials, and catalog state before retrying.',
            { input: password + '\n' + extraInput, timeout });
    }

    async function inventory(snapshot, wait = false) {
        const until = Date.now() + 30000;
        for (;;) {
            let output;
            try {
                output = psql(snapshot, settings.DATABASE_USERNAME, record.credentials.admin,
                    'BEGIN READ ONLY;\n' + inventorySql + '\n\\echo :catalog_state :catalog_cluster :catalog_admin\nROLLBACK;');
            } catch (error) {
                if (!wait || Date.now() >= until) throw error;
                await delay(500);
                continue;
            }
            const [state, cluster, admin] = output.split(' ');
            if (!['fresh', 'provisioned', 'unknown'].includes(state) || !/^\d+$/.test(cluster) || admin !== settings.DATABASE_USERNAME) {
                throw fail('Local PostgreSQL inventory was incomplete. Stop and verify the target.');
            }
            return { state, cluster, admin };
        }
    }

    function apply(snapshot, { cluster, admin }) {
        const sql = [
            "BEGIN; SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '15s';",
            'DO $$ BEGIN IF NOT pg_try_advisory_xact_lock(1146049352, 1) THEN RAISE EXCEPTION \'Local schema operation already running\'; END IF; END $$;',
            inventorySql,
            "SELECT 1 / ((:'catalog_state' = 'fresh' AND :'catalog_cluster' = :'expected_cluster')::integer) AS verified",
            '\\gset provision_',
            grantSql,
            inventorySql,
            "SELECT 1 / ((:'catalog_state' = 'provisioned' AND :'catalog_cluster' = :'expected_cluster')::integer) AS verified",
            '\\gset provision_',
            'COMMIT;',
        ].join('\n');
        const { runtime, migration } = record.credentials;
        psql(snapshot, admin, record.credentials.admin, sql, `${runtime}\n${runtime}\n${migration}\n${migration}\n`,
            { expected_cluster: cluster }, 30000);
    }

    function auth(snapshot) {
        for (const [user, password] of [[databaseRole, record.credentials.runtime], [migrationRole, record.credentials.migration]]) {
            const sql = "BEGIN READ ONLY; SELECT current_database(), current_user, host(inet_server_addr()), public.uuid_generate_v4() IS NOT NULL; ROLLBACK;";
            if (psql(snapshot, user, password, sql) !== `${record.database}|${user}|${snapshot.containers.database.address}|t`) {
                throw fail('A restricted Local login or UUID permission did not match the approved target.');
            }
        }
    }

    function createReplacement(id, volume = 'db_data') {
        const name = project + '_' + volume;
        docker(['volume', 'create', '--driver', 'local',
            '--label', 'com.docker.compose.project=' + project,
            '--label', 'com.docker.compose.volume=' + volume,
            '--label', label + '=' + record.id, '--label', recoveryLabel + '=' + id, name],
        'Could not create the replacement volume. Preserve existing resources and rerun npm run docker:setup.');
    }

    // Docker may return an existing volume from create. Check the recovery label
    // together with the inventory identity. Only retained pgAdmin storage
    // predates this recovery and can be verified without the new label.
    function verifyReplacement(id, identity, volume = 'db_data') {
        if (!id && !(volume === 'pgadmin_data' && id === null)) throw fail(preflightFailure);
        const tag = id ? '{{index .Labels "' + recoveryLabel + '"}}' : '';
        const actual = metadata(['volume', 'inspect', project + '_' + volume, '--format',
            '{{.CreatedAt}}|{{.Driver}}|{{index .Labels "com.docker.compose.volume"}}|' +
            '{{index .Labels "com.docker.compose.project"}}|{{index .Labels "' + label + '"}}|' +
            tag + '|{{if .Options}}1{{else}}0{{end}}']);
        if (!identity || actual !== identity + '|' + (id ?? '') + '|0') {
            const service = volume === 'db_data' ? 'PostgreSQL' : 'pgAdmin';
            throw fail(`Unexpected ${service} replacement volume. Preserve it and review Local recovery.`);
        }
    }

    // Docker can populate an empty volume during container creation. Hold a
    // read-only, no-copy reference while rechecking it and binding pgAdmin.
    function withPgAdminVolume(bind) {
        const holder = docker(['create', '--pull', 'never', '--network', 'none', '--mount',
            `type=volume,source=${project}_pgadmin_data,target=/var/lib/pgadmin,readonly,volume-nocopy`,
            'dpage/pgadmin4:latest'], 'Could not reserve pgAdmin storage. Review Local recovery.');
        if (!/^[0-9a-f]{64}$/.test(holder)) throw fail(preflightFailure);
        try {
            bind();
        } finally {
            docker(['rm', holder], 'Could not release the temporary pgAdmin volume reference. Preserve the volume and review Local recovery.');
        }
    }

    function pgAdminStartup(inspect) {
        // Read only the two startup fields. Never echo arguments or JSON parse errors.
        const message = 'Could not verify pgAdmin startup configuration. Review Local recovery.';
        const raw = docker([...inspect, '--format', '[{{json .Config.Entrypoint}},{{json .Config.Cmd}}]'], message);
        let fields;
        try {
            fields = JSON.parse(raw);
        } catch {
            throw fail(message);
        }
        if (!Array.isArray(fields) || fields.length !== 2
            || !fields.every(field => field === null || (Array.isArray(field) && field.every(arg => typeof arg === 'string')))) {
            throw fail(message);
        }
        // Docker can represent an unset command as either null or an empty array.
        const [entrypoint, command] = fields.map(field => field ?? []);
        if (!(entrypoint[0] ?? command[0])) throw fail(message);
        return JSON.stringify([entrypoint, command]);
    }

    function deliverPgAdminFiles(id, admin) {
        if (!/^[0-9a-f]{64}$/.test(id) || admin !== settings.DATABASE_USERNAME) throw fail(preflightFailure);
        const image = imageId('dpage/pgadmin4:latest');
        if (metadata(['inspect', id, '--format', '{{.Image}}']) !== image) {
            throw fail('The pgAdmin image changed. Review Local recovery before delivering credentials.');
        }
        if (pgAdminStartup(['container', 'inspect', id]) !== pgAdminStartup(['image', 'inspect', image])) {
            throw fail('The pgAdmin startup configuration differs from the verified image. Review Local recovery.');
        }
        docker(['cp', '-a', '-', id + ':/'], 'Could not deliver managed pgAdmin files. Preserve storage and retry setup.', {
            input: pgAdminFiles(record.credentials.pgadmin, pgAdminPreset(admin, record.database)),
        });
    }

    function startPgAdmin(id) {
        if (!/^[0-9a-f]{64}$/.test(id)) throw fail(preflightFailure);
        docker(['start', id], 'Could not start the verified pgAdmin container. Review Local recovery.', { timeout: 45000 });
    }

    function ensure(service, existing, admin, createOnly = false) {
        const bindings = { ...settings };
        if (service === 'database') {
            bindings.DOSHKA_DB_ADMIN_SECRET = record.credentials.admin;
        } else {
            bindings.DOSHKA_PGADMIN_SECRET = record.credentials.pgadmin;
            bindings.DOSHKA_PGADMIN_PRESET = pgAdminPreset(admin, record.database);
        }
        const args = ['compose', '--project-name', project, '--env-file', '/dev/null',
            ...composeFiles.flatMap((file) => ['-f', file])];
        if (createOnly) {
            args.push('create', '--no-recreate', '--no-build', '--pull', 'never', service);
        } else {
            args.push(...(existing ? ['start', service] : ['up', '-d', '--no-deps', '--no-recreate', '--no-build', '--pull', 'never', service]));
        }
        docker(args, `Could not start managed ${service}. Verify the cached image, ports, and Local resources.`, { bindings, timeout: 45000 });
    }

    async function ready(snapshot) {
        if (snapshot.containers.database?.state !== 'running' || snapshot.containers.pgadmin?.state !== 'running') {
            throw fail('Managed PostgreSQL and pgAdmin must both be running to finish verification.');
        }
        const until = Date.now() + 60000;
        while (Date.now() < until) {
            try {
                const response = await fetch(`http://127.0.0.1:${settings.PGADMIN_PORT}/misc/ping`, {
                    redirect: 'manual', signal: AbortSignal.timeout(1500),
                });
                if (response.ok) return;
            } catch {}
            await delay(1000);
        }
        throw fail('Managed pgAdmin did not become ready. Preserve its volume and inspect the Local service diagnostics.');
    }

    return { target, resources, inventory, approve, createReplacement, verifyReplacement, withPgAdminVolume, deliverPgAdminFiles, startPgAdmin, ensure, apply, auth, ready, assertTarget, docker, psql, imageId, inspectCluster };
}

async function provisionLocal({ root, envFile, project, env, readTarget }) {
    const target = readTarget();
    await withProvisioningRecord({ root, envFile, project, daemon: target.daemon }, async (managed) => {
        if (managed.recovery.pending()) throw new Error('Recovery pending. Run npm run docker:setup without flags.');
        const operations = dockerProvisioning({ root, project, env, target, readTarget }, managed);
        await provision(operations, managed);
    });
    console.log('PostgreSQL prerequisites and pgAdmin prepared. Initial schema preparation is still required.');
    return 0;
}

module.exports = { dockerProvisioning, matchesVolume, pgAdminPreset, provision, provisionLocal, verifyPinnedDatabase };
