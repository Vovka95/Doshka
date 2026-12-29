const { createHash } = require('node:crypto');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { createInterface } = require('node:readline/promises');
const { setTimeout: delay } = require('node:timers/promises');
const { managedBindings, withProvisioningRecord } = require('./local-managed-config.cjs');
const { dockerProvisioning, matchesVolume, pgAdminPreset, provision, verifyPinnedDatabase } = require('./local-provision.cjs');

const initialMigration = 'InitSchema1772654285985';
const base = 'infrastructure/docker-compose.yml';
const managedFile = 'infrastructure/docker-compose.managed.yml';
const migrationFile = 'infrastructure/docker-compose.migration.yml';
const scopedFile = 'infrastructure/docker-compose.initial-migration.yml';
const imagePattern = /^sha256:[0-9a-f]{64}$/;
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);

async function confirm(operation, scope) {
    if (!process.stdin.isTTY || !process.stderr.isTTY) {
        throw new Error(`Local ${operation} requires explicit confirmation in an interactive terminal.`);
    }
    const phrase = `${operation} ${createHash('sha256').update(JSON.stringify(scope)).digest('hex').slice(0, 16)}`;
    console.error(`Review the exact Local ${operation} scope:\n${JSON.stringify(scope, null, 2)}`);
    const terminal = createInterface({ input: process.stdin, output: process.stderr });
    const controller = new AbortController();
    terminal.once('close', () => controller.abort());
    terminal.once('SIGINT', () => controller.abort());
    try {
        const answer = await terminal.question(`Type "${phrase}" to approve: `, { signal: controller.signal });
        if (answer !== phrase) {
            throw new Error(`Local ${operation} cancelled.`);
        }
    } catch (error) {
        if (controller.signal.aborted) throw new Error(`Local ${operation} cancelled.`);
        throw error;
    } finally {
        terminal.close();
    }
}

function manifestValid(manifest) {
    return Array.isArray(manifest) && manifest.length > 0
        && manifest.every((entry) => entry && /^[A-Za-z][A-Za-z0-9]*\d{13}$/.test(entry.name)
            && /^[0-9a-f]{64}$/.test(entry.sha256))
        && new Set(manifest.map(({ name }) => name)).size === manifest.length;
}

function reviewedBatch(artifact, state, initial) {
    if (!imagePattern.test(artifact.image) || !manifestValid(artifact.manifest)) {
        throw new Error('The compiled Local migration manifest is invalid.');
    }
    const history = state.history ?? [];
    const names = artifact.manifest.map(({ name }) => name);
    if (!same(history, names.slice(0, history.length).map((name) => ({ name, timestamp: name.slice(-13) })))) {
        throw new Error('Local migration history does not match the reviewed artifact. No migration was executed.');
    }
    const pending = names.slice(history.length);
    if (initial && (state.history !== null || !same(pending, [initialMigration]))) {
        throw new Error('Setup accepts only the reviewed initial migration on an empty application schema.');
    }
    return pending;
}

function checkedPin(managed, snapshot) {
    const value = managed.cluster.read();
    const [cluster, volume, ...extra] = value?.split('\n') ?? [];
    if (managed.intent.read() !== managed.record.id || !/^\d+$/.test(cluster)
        || !volume || extra.length || snapshot.volumes.db_data !== volume) {
        throw new Error('The verified PostgreSQL volume is missing or changed. Preserve the volumes and review Local recovery.');
    }
    return cluster;
}

function checkedIntent(managed, cluster) {
    const text = managed.migrationIntent.read();
    if (!text) return undefined;
    return validateIntent(managed, cluster, text);
}

function validateIntent(managed, cluster, text) {
    let value;
    try {
        value = JSON.parse(text);
    } catch {}
    if (!value || value.installation !== managed.record.id || value.cluster !== cluster
        || !imagePattern.test(value.artifact?.image) || !manifestValid(value.artifact?.manifest)
        || !same(value.artifact.manifest.map(({ name }) => name), [initialMigration])) {
        throw new Error('The initial migration checkpoint is inconsistent. Review Local recovery.');
    }
    return value.artifact;
}

function expectedInitialHistory(state) {
    return Array.isArray(state.history)
        && state.history[0]?.name === initialMigration
        && state.history[0]?.timestamp === initialMigration.slice(-13);
}

function verifyCheckoutHistory(root, state) {
    const expected = readdirSync(join(root, 'webApi/src/migrations')).filter((file) => file.endsWith('.ts')).sort().map((file) => {
        const match = /^(\d{13})-([A-Za-z][A-Za-z0-9]*)\.ts$/.exec(file);
        if (!match) throw new Error('The checkout contains an unexpected migration filename.');
        return { name: match[2] + match[1], timestamp: match[1] };
    });
    if (!same(expected, state.history)) {
        throw new Error('The Local schema history does not match this checkout. Review later migrations with npm run docker:migration:run.');
    }
}

function requireSchema(state, cluster) {
    if (state.cluster !== cluster || state.state === 'unknown') {
        throw new Error('PostgreSQL identity, schema, or privileges are unexpected. No automatic repair was attempted.');
    }
}

function appsRunning(snapshot) {
    return ['doshka_web_api', 'doshka_web_client'].some((name) => snapshot.containers[name]?.state === 'running');
}

async function prepareSchema(ops, managed, snapshot, state, cluster, initial = true) {
    const { record, migrationIntent } = managed;
    const prior = checkedIntent(managed, cluster);
    requireSchema(state, cluster);
    if (state.state !== 'unapplied' && (!prior || !expectedInitialHistory(state))) {
        throw new Error('Local schema history is not linked to an approved initial migration for this installation.');
    }
    if (initial && state.state === 'ready') {
        await ops.runtime(snapshot);
        return;
    }
    if (!initial && state.state !== 'ready') {
        throw new Error('Finish the initial managed setup before running later migrations.');
    }
    if (appsRunning(snapshot)) {
        throw new Error('Stop the Local application before applying migrations or Runtime grants.');
    }

    async function verifyPrerequisites() {
        const inventory = await ops.inventory(snapshot);
        if (inventory.state !== 'provisioned' || inventory.cluster !== cluster) {
            throw new Error('Local migration prerequisites changed. Review the cluster and privileges before retrying.');
        }
    }

    async function revalidate(expected) {
        ops.assertTarget();
        const current = ops.resources();
        if (!same(current, snapshot) || !same(await ops.schema(current), expected)) {
            throw new Error('The Local target or catalog changed after review. Rerun setup to review the new state.');
        }
    }

    if (state.state === 'unapplied' || !initial) {
        // A saved artifact identifies the batch, not the current role grants.
        if (initial && prior) await verifyPrerequisites();
        const artifact = await ops.artifact(initial ? prior?.image : undefined);
        if (initial && prior && !same(prior, artifact)) {
            throw new Error('The previously approved initial artifact changed. Review recovery before retrying.');
        }
        const pending = reviewedBatch(artifact, state, initial);
        if (pending.length === 0) {
            console.log('No pending Local migrations in the reviewed artifact.');
            return;
        }
        const history = (state.history ?? []).map(({ name }) => name);
        const execution = {
            image: artifact.image, manifest: artifact.manifest, address: snapshot.containers.database.address,
            started: state.started, initial, history, hasHistory: state.history !== null, pending,
        };
        await ops.confirm('migrate', { ...ops.target, installation: record.id, project: record.project,
            database: record.database, cluster, volume: snapshot.volumes.db_data, ...execution });
        await revalidate(state);
        if (initial) await verifyPrerequisites();
        if (initial && !prior) migrationIntent.write(JSON.stringify({ installation: record.id, cluster, artifact }));
        await ops.migrate(execution);
        const applied = await ops.schema(ops.resources());
        requireSchema(applied, cluster);
        if (!same(applied.history, [...history, ...pending].map((name) => ({ name, timestamp: name.slice(-13) })))) {
            throw new Error('The Local migration result differs from the approved batch. Review history before retrying.');
        }
        state = applied;
        if (!initial) return;
    }

    if (state.state !== 'grants-pending' || state.history.length !== 1 || !expectedInitialHistory(state)) {
        throw new Error('Initial schema or Runtime grants are in an unexpected state. Review Local recovery.');
    }
    await ops.confirm('grant-runtime', { ...ops.target, installation: record.id, project: record.project,
        database: record.database, cluster, volume: snapshot.volumes.db_data, history: state.history,
        privileges: ['SELECT, INSERT, UPDATE on user, user_token and auth_session', 'DELETE on user_token and auth_session'] });
    await revalidate(state);
    await ops.grant(snapshot, state);
    const ready = await ops.schema(ops.resources());
    requireSchema(ready, cluster);
    if (ready.state !== 'ready' || !same(ready.history, state.history)) {
        throw new Error('Runtime readiness did not pass after the approved grants. Review Local recovery.');
    }
    await ops.runtime(ops.resources());
}

function schemaOperations(options, managed) {
    const { root, project } = options;
    const { settings, record } = managed;
    const ops = dockerProvisioning({ ...options, allowApplications: true }, managed);
    const stateSql = readFileSync(join(root, 'infrastructure/postgres/local-schema-state.sql'), 'utf8');
    const grantSql = readFileSync(join(root, 'infrastructure/postgres/local-runtime-grants.sql'), 'utf8');
    const compose = (files, args, bindings = {}, timeout = 120000) => ops.docker([
        'compose', '--project-name', project, '--env-file', '/dev/null',
        ...files.flatMap((file) => ['-f', file]), ...args,
    ], 'The Local Compose operation failed. Verify the Local images and resources before retrying.',
    { bindings: { ...settings, ...bindings }, timeout });
    function schema(snapshot) {
        const result = ops.psql(snapshot, settings.DATABASE_USERNAME, record.credentials.admin,
            'BEGIN READ ONLY;\n' + stateSql + '\n\\echo :schema_result\nROLLBACK;');
        try {
            return JSON.parse(result);
        } catch {
            throw new Error('The Local schema inspection was incomplete. No repair was attempted.');
        }
    }
    async function waitSchema() {
        const until = Date.now() + 30000;
        for (;;) {
            try {
                return schema(ops.resources());
            } catch (error) {
                if (Date.now() >= until) throw error;
                await delay(500);
            }
        }
    }
    return {
        ...ops,
        confirm,
        schema,
        prepareImages(includePgAdmin) {
            ops.assertTarget();
            const images = ops.docker(['image', 'ls', '--format', '{{.Repository}}:{{.Tag}}'],
                'Could not check the Local service images.').split('\n');
            const required = includePgAdmin ? ['postgres:16', 'dpage/pgadmin4:latest'] : ['postgres:16'];
            for (const reference of required.filter((image) => !images.includes(image))) {
                console.log(`Fetching the Local service image ${reference}.`);
                ops.docker(['pull', reference], 'Could not fetch the Local service image.', { timeout: 180000 });
            }
        },
        async startVerifiedDatabase(snapshot, cluster) {
            if (snapshot.containers.database?.state === 'running') return schema(snapshot);
            verifyPinnedDatabase(ops, snapshot, cluster);
            ops.ensure('database', snapshot.containers.database, settings.DATABASE_USERNAME);
            return waitSchema();
        },
        artifact(pinnedImage) {
            if (!pinnedImage) {
                console.log('Building the Local Migration artifact without credentials.');
                compose([base, migrationFile], ['build', 'migration'], {}, 600000);
            }
            const image = ops.imageId(pinnedImage ?? `${project}-migration:latest`);
            if (pinnedImage && image !== pinnedImage) throw new Error('The approved Local image changed.');
            const text = ops.docker([
                'run', '--rm', '--pull', 'never', '--network', 'none', '--read-only', '-e', 'APP_ENV=local',
                '--entrypoint', 'node', image, '/app/webApi/dist/infrastructure/config/migration-cli.js', '--local-manifest',
            ], 'The Local Migration artifact could not be inspected.');
            try {
                return { image, manifest: JSON.parse(text) };
            } catch {
                throw new Error('The Local Migration artifact did not return a valid manifest.');
            }
        },
        migrate(scope) {
            if (ops.imageId(scope.image) !== scope.image) throw new Error('The approved Local image changed.');
            console.log('Applying the approved Local migration batch.');
            const result = compose([base, migrationFile, scopedFile], ['run', '--rm', '--no-deps', '--pull', 'never', 'migration'], {
                ...managedBindings(record, 'migration'),
                DOSHKA_LOCAL_MIGRATION_IMAGE: scope.image,
                DOSHKA_LOCAL_MIGRATION_SCOPE: JSON.stringify(scope),
            });
            if (result !== `Migrations applied: ${scope.pending.length}`) {
                throw new Error('The Migration service result was unexpected. Inspect Local history before retrying.');
            }
        },
        reset(snapshot, state) {
            const sql = [
                "BEGIN; SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '15s';",
                "SET LOCAL search_path = pg_catalog;",
                "DO $$ BEGIN IF NOT pg_try_advisory_xact_lock(1146049352, 1) THEN RAISE EXCEPTION 'Local schema operation already running'; END IF; END $$;",
                'LOCK TABLE ONLY public.migrations IN SHARE MODE;',
                'LOCK TABLE ONLY public."user", ONLY public.user_token, ONLY public.auth_session IN ACCESS EXCLUSIVE MODE;',
                stateSql,
                readFileSync(join(root, 'infrastructure/postgres/local-reset.sql'), 'utf8'),
                'COMMIT;',
                '\\echo reset-complete',
            ].join('\n');
            const result = ops.psql(snapshot, settings.DATABASE_USERNAME, record.credentials.admin, sql,
                '', { approved_state: JSON.stringify(state) }, 30000);
            if (result !== 'reset-complete') throw new Error('Missing Local reset acknowledgement.');
        },
        grant(snapshot, state) {
            console.log('Applying the approved Runtime table grants.');
            const sql = [
                "BEGIN; SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '15s';",
                "DO $$ BEGIN IF NOT pg_try_advisory_xact_lock(1146049352, 1) THEN RAISE EXCEPTION 'Local schema operation already running'; END IF; END $$;",
                stateSql,
                "SELECT 1 / ((:'schema_result'::jsonb = :'approved_state'::jsonb)::integer) AS verified",
                '\\gset check_',
                grantSql,
                stateSql,
                "SELECT 1 / (((:'schema_result'::jsonb - 'state') = (:'approved_state'::jsonb - 'state') AND :'schema_result'::jsonb->>'state' = 'ready')::integer) AS verified",
                '\\gset check_',
                'COMMIT;',
            ].join('\n');
            ops.psql(snapshot, settings.DATABASE_USERNAME, record.credentials.admin, sql,
                '', { approved_state: JSON.stringify(state) }, 30000);
        },
        runtime(snapshot) {
            const result = ops.psql(snapshot, 'doshka_runtime', record.credentials.runtime,
                'BEGIN READ ONLY; SELECT current_database(), current_user, host(inet_server_addr()), public.uuid_generate_v4() IS NOT NULL; ROLLBACK;');
            if (result !== `${record.database}|doshka_runtime|${snapshot.containers.database.address}|t`) {
                throw new Error('The Local Runtime login or UUID permission could not be verified.');
            }
        },
        startApps(snapshot, expected) {
            const { DOSHKA_RUNTIME_CONFIG_SECRET } = managedBindings(record, 'runtime');
            const list = ops.docker(['image', 'ls', '--format', '{{.Repository}}:{{.Tag}}'], 'Could not check the Local application images.').split('\n');
            const services = ['doshka_web_api', 'doshka_web_client'];
            const missing = services.filter((service) => !list.includes(`${project}-${service}:latest`));
            if (missing.length) compose([base], ['build', ...missing], {}, 600000);
            ops.assertTarget();
            if (!same(snapshot, ops.resources())) throw new Error('Local resources changed before application startup.');
            if (snapshot.containers.pgadmin?.state !== 'running') {
                ops.ensure('pgadmin', snapshot.containers.pgadmin, settings.DATABASE_USERNAME);
            }
            // Only the inbox may pull its pinned image. Wait for its bundled readiness check.
            ops.assertTarget();
            compose([base, managedFile], [
                'up', '-d', '--no-deps', '--no-recreate', '--no-build', '--pull', 'missing',
                '--wait', '--wait-timeout', '60', 'mailpit',
            ], {}, 240000);
            ops.assertTarget();
            const ready = ops.resources();
            if (ready.containers.mailpit?.state !== 'running'
                || ready.volumes.db_data !== snapshot.volumes.db_data
                || !same(schema(ready), expected)) {
                throw new Error('Local inbox or database readiness changed before application startup.');
            }
            compose([base, managedFile], ['up', '-d', '--no-deps', '--no-recreate', '--no-build', '--pull', 'never', ...services],
                { DOSHKA_RUNTIME_CONFIG_SECRET, DOSHKA_PGADMIN_PRESET: pgAdminPreset(settings.DATABASE_USERNAME, record.database) });
        },
        stop() {
            compose([base, managedFile], ['down']);
        },
    };
}

function setupAction(ops, managed, snapshot) {
    const saved = managed.cluster.read();
    if (saved === undefined) {
        if (managed.migrationIntent.read() !== undefined) {
            throw new Error('Migration checkpoint without a PostgreSQL cluster pin. Preserve the installation for operator review.');
        }
        return 'provision';
    }

    const { project, id } = managed.record;
    const [cluster, volume, ...extra] = saved.split('\n');
    if (managed.intent.read() !== id || !/^\d+$/.test(cluster) || extra.length
        || !volume || !matchesVolume(volume, 'db_data', project, id)) {
        throw new Error('Invalid Managed Local PostgreSQL checkpoint. Preserve the installation for operator review.');
    }
    if (snapshot.volumes.db_data === volume) return 'verify';
    if (snapshot.volumes.db_data !== undefined) {
        throw new Error('PostgreSQL volume identity changed. Preserve the volume and verify the Docker target and original installation.');
    }

    const receipt = managed.migrationIntent.read();
    if (receipt !== undefined) validateIntent(managed, cluster, receipt);
    if (Object.keys(snapshot.containers).some(service => service !== 'mailpit')) {
        throw new Error('PostgreSQL volume missing with conflicting Local containers. Review the project containers and preserve all volumes before retrying setup.');
    }
    ops.assertTarget();
    return 'recover';
}

function verifyPgAdminVolume(ops, saved, identity) {
    if (!identity || (saved.pgAdminVolume !== null && saved.pgAdminVolume !== identity)) {
        throw new Error('The approved pgAdmin volume is missing or changed. Preserve the installation for operator review.');
    }
    ops.verifyReplacement(saved.pgAdminVolume === null ? saved.id : null, identity, 'pgadmin_data');
}

// Use the same storage checks after interruption, including after the cluster was pinned.
function recoveryOperations(ops, saved, identity) {
    let startedId;
    function resources() {
        const current = ops.resources({ pgAdminDelivery: true });
        if (current.volumes.pgadmin_data !== identity) throw new Error('The pgAdmin volume changed during recovery.');
        verifyPgAdminVolume(ops, saved, identity);
        const pgAdmin = current.containers.pgadmin;
        if (startedId && (pgAdmin?.id !== startedId || pgAdmin.state !== 'running')) {
            throw new Error('The verified pgAdmin container changed or stopped. Preserve storage and review Local recovery.');
        }
        return current;
    }

    function startRecoveryPgAdmin(expected, admin) {
        if (!expected.containers.pgadmin) {
            ops.withPgAdminVolume(() => {
                ops.assertTarget();
                if (!same(resources(), expected)) throw new Error('Local resources changed before binding pgAdmin.');
                ops.ensure('pgadmin', undefined, admin, true);
            });
        }
        ops.assertTarget();
        const bound = resources();
        const container = bound.containers.pgadmin;
        const prior = expected.containers.pgadmin;
        if (!container || !['created', 'exited'].includes(container.state)
            || (prior ? !same(prior, container) : container.state !== 'created')
            || !same({ ...bound, containers: { ...bound.containers, pgadmin: undefined } },
                { ...expected, containers: { ...expected.containers, pgadmin: undefined } })) {
            throw new Error('Could not verify the stopped pgAdmin container. Preserve the volumes and review Local recovery.');
        }
        ops.deliverPgAdminFiles(container.id, admin);
        ops.assertTarget();
        if (!same(resources(), bound)) throw new Error('Local resources changed during pgAdmin file delivery.');
        ops.startPgAdmin(container.id);
        startedId = container.id;
        ops.assertTarget();
    }
    return { ...ops, resources, startRecoveryPgAdmin };
}

async function recoverDatabase(ops, managed, snapshot, pending) {
    const { record, recovery, intent, cluster, migrationIntent } = managed;
    const checkpoints = pending ? pending.checkpoints : recovery.snapshot();
    const [previous, volume] = checkpoints['cluster-id'].split('\n');
    const name = record.project + '_db_data';
    const existing = snapshot.volumes.db_data;
    const pgAdmin = snapshot.volumes.pgadmin_data;
    function verifyReviewedStorage() {
        if (pending && (pgAdmin || pending.pgAdminVolume !== null)) verifyPgAdminVolume(ops, pending, pgAdmin);
        if (!pending && pgAdmin) ops.verifyReplacement(null, pgAdmin, 'pgadmin_data');
    }
    verifyReviewedStorage();
    const active = () => [intent.read(), cluster.read(), migrationIntent.read()];
    const reviewed = active();
    if (existing) {
        if (!pending || cluster.read() !== undefined || migrationIntent.read() !== undefined
            || (intent.read() !== undefined && intent.read() !== record.id)) {
            throw new Error('Unexpected database or checkpoints during recovery. Preserve the installation for operator review.');
        }
        ops.verifyReplacement(pending.id, existing);
    }
    if (Object.keys(snapshot.containers).some(service => service !== 'mailpit' && !(existing && service === 'database'))) {
        throw new Error('Conflicting Local containers. Preserve the volumes and review the project before retrying setup.');
    }
    ops.assertTarget();
    console.error(pending ? 'Managed Local database recovery is incomplete.' : `Managed Local PostgreSQL volume ${name} is missing.`);
    console.error('Cancel if deletion was unintended. Verify the Docker target or restore a backup. Recovery cannot restore deleted data.');
    console.error('Recovery preserves installation credentials and existing pgAdmin and Mailpit volumes. Migration and Runtime grants require separate approvals.');
    await ops.confirm('recover', {
        ...ops.target, project: record.project, database: record.database, installation: record.id,
        previousCluster: previous, previousVolume: volume, replacement: name, resources: snapshot,
        pgAdminVolume: pgAdmin ? 'Preserve verified pgAdmin storage' : 'Create new pgAdmin storage',
        recovery: pending?.id, checkpoints: createHash('sha256').update(JSON.stringify(checkpoints)).digest('hex'),
        operations: ['Archive previous database checkpoints', 'Initialize or resume an empty database and pgAdmin',
            'Create restricted roles, uuid-ossp and prerequisite grants'],
    });
    function unchanged() {
        ops.assertTarget();
        verifyReviewedStorage();
        if (!same(snapshot, ops.resources()) || !same(pending, recovery.pending()) || !same(reviewed, active())) {
            throw new Error('Local recovery target changed. Preserve the resources and rerun npm run docker:setup.');
        }
    }
    unchanged();
    ops.prepareImages(true);
    unchanged();
    const saved = pending ?? recovery.archive(checkpoints, pgAdmin ?? null);
    if (!existing) {
        if (pending) recovery.resume(saved);
        ops.assertTarget();
        if (!same(snapshot, ops.resources())) throw new Error('Resources changed before volume creation. Review Local recovery.');
        ops.createReplacement(saved.id);
    }

    // Establish both volume identities before Compose can create either service.
    const replacement = existing ?? ops.resources().volumes.db_data;
    const expected = { ...snapshot, present: true, volumes: { ...snapshot.volumes, db_data: replacement } };
    ops.assertTarget();
    if (!same(ops.resources(), expected)) throw new Error('Unexpected Local resources before pgAdmin volume preparation.');
    ops.verifyReplacement(saved.id, replacement);
    if (!pgAdmin) {
        ops.createReplacement(saved.id, 'pgadmin_data');
        expected.volumes.pgadmin_data = ops.resources().volumes.pgadmin_data;
    }
    const guarded = recoveryOperations(ops, saved, expected.volumes.pgadmin_data);
    function verifiedResources() {
        const current = guarded.resources();
        if (!replacement || current.volumes.db_data !== replacement
            || (snapshot.network && current.network !== snapshot.network)
            || !same(current.containers.mailpit, snapshot.containers.mailpit)
            || current.volumes.mailpit_data !== snapshot.volumes.mailpit_data
            || Object.keys(current.containers).some(service => service.startsWith('doshka_web_'))) {
            throw new Error('Local resources changed during recovery. Preserve the volumes and review Local recovery.');
        }
        ops.verifyReplacement(saved.id, replacement);
        return current;
    }
    ops.assertTarget();
    const before = verifiedResources();
    if (!same(before, expected)) {
        throw new Error('Unexpected Local resources before database creation. Review Local recovery.');
    }
    if (!before.containers.database) ops.ensure('database', undefined, undefined, true);
    ops.assertTarget();
    const bound = verifiedResources();
    if (!bound.containers.database || (!before.containers.database && bound.containers.database.state !== 'created')) {
        throw new Error('Could not verify the replacement container before startup. Review Local recovery.');
    }
    if (!same(saved, recovery.pending()) || cluster.read() !== undefined || migrationIntent.read() !== undefined) {
        throw new Error('Recovery checkpoints changed before provisioning. Preserve the installation for operator review.');
    }
    if (intent.read() === undefined) intent.write(record.id);
    await provision({
        ...guarded, resources: verifiedResources,
        async inventory(current, wait) {
            const status = await ops.inventory(current, wait);
            if (status.cluster === previous) throw new Error('Previous cluster found. Stop and review Local recovery.');
            return status;
        },
        // The exact recovery approval includes provisioning this replacement only.
        approve: async (_target, _record, initial) => {
            if (!same(initial, bound)) throw new Error('Replacement changed after approval. Review Local recovery.');
        },
    }, managed);
    return { saved, guarded };
}

async function manageSchema(options, action) {
    const target = options.readTarget();
    return withProvisioningRecord({ ...options, daemon: target.daemon }, async (managed) => {
        const ops = schemaOperations({ ...options, target }, managed);
        try {
            return await runSchema(action, ops, managed, options.root);
        } catch (error) {
            if (action === 'setup' && managed.recovery.pending()) {
                console.error('Recovery is incomplete. Preserve the volumes and checkpoints. Verify the target and rerun npm run docker:setup to review remaining steps.');
            }
            throw error;
        }
    });
}

async function runSchema(action, ops, managed, root) {
    let recovery = managed.recovery.pending();
    if (recovery && action !== 'setup') throw new Error('Recovery pending. Run npm run docker:setup without flags.');
    if (action === 'reset') return resetLocal(ops, managed, root);
    if (action === 'dev' || action === 'stop') {
        return managedDaily(action, ops, managed, root);
    }
    let snapshot = ops.resources();
    const pin = recovery && managed.cluster.read();
    const resuming = recovery && (pin === undefined || pin === recovery.checkpoints['cluster-id']);
    if (recovery && !resuming) {
        verifyPgAdminVolume(ops, recovery, snapshot.volumes.pgadmin_data);
        ops = recoveryOperations(ops, recovery, snapshot.volumes.pgadmin_data);
        ops.verifyReplacement(recovery.id, snapshot.volumes.db_data);
        checkedPin(managed, snapshot);
    }
    const step = resuming ? 'recover' : action === 'setup' && setupAction(ops, managed, snapshot);
    if (step === 'recover') {
        const result = await recoverDatabase(ops, managed, snapshot, recovery);
        recovery = result.saved;
        ops = result.guarded;
        snapshot = ops.resources();
    } else if (step === 'provision') {
        if (snapshot.present && managed.intent.read() !== managed.record.id) {
            throw new Error('Unexpected Local resources are present. No environment was adopted.');
        }
        ops.prepareImages(true);
        await provision(ops, managed);
        snapshot = ops.resources();
    }
    const cluster = checkedPin(managed, snapshot);
    if (action === 'setup' && snapshot.containers.database?.state !== 'running') {
        ops.prepareImages(false);
    }
    let state = await ops.startVerifiedDatabase(snapshot, cluster);
    snapshot = ops.resources();
    if (action === 'setup' && state.state === 'unknown' && state.cluster === cluster
        && !managed.migrationIntent.read() && state.history === null) {
        const prerequisites = await ops.inventory(snapshot);
        if (prerequisites.state === 'fresh' && prerequisites.cluster === cluster) {
            ops.prepareImages(true);
            await provision(ops, managed);
            snapshot = ops.resources();
            state = ops.schema(snapshot);
        }
    }
    requireSchema(state, cluster);

    if (action === 'setup' && state.state === 'unapplied' && step === 'verify') {
        if (checkedIntent(managed, cluster)) {
            // A previous migration attempt reached this verified, unapplied state.
            await ops.auth(snapshot);
        } else {
            ops.prepareImages(true);
            await provision(ops, managed);
            snapshot = ops.resources();
            state = ops.schema(snapshot);
        }
    }
    if (action === 'setup' && !snapshot.volumes.pgadmin_data) {
        throw new Error('The managed pgAdmin volume is missing. Review the Local installation before continuing.');
    }
    await prepareSchema(ops, managed, snapshot, state, cluster, action === 'setup');
    if (action === 'setup') {
        const final = ops.resources();
        verifyCheckoutHistory(root, ops.schema(final));
        if (recovery) {
            ops.assertTarget();
            ops.verifyReplacement(recovery.id, final.volumes.db_data);
            if (checkedPin(managed, final) !== cluster) throw new Error('Replacement cluster changed during setup.');
            managed.recovery.finish(recovery);
        }
        console.log('Managed Local schema and Runtime access verified. Run npm run docker:dev.');
    }
    return 0;
}

async function resetLocal(ops, managed, root) {
    const snapshot = ops.resources();
    const cluster = checkedPin(managed, snapshot);
    const receipt = checkedIntent(managed, cluster);
    if (!receipt || !snapshot.volumes.pgadmin_data) {
        throw new Error('Managed Local setup is incomplete. Verify the installation and preserve its volumes.');
    }
    if (appsRunning(snapshot)) throw new Error('Run npm run docker:stop before resetting Local data.');

    function verifyTarget(expected) {
        ops.assertTarget();
        if (!same(ops.resources(), expected) || checkedPin(managed, expected) !== cluster
            || !same(checkedIntent(managed, cluster), receipt)) {
            throw new Error('Managed Local resources or checkpoints changed. Verify the installation before retrying.');
        }
    }

    verifyTarget(snapshot);
    await ops.confirm('reset', {
        ...ops.target, project: managed.record.project, installation: managed.record.id,
        database: managed.record.database, cluster, volume: snapshot.volumes.db_data,
        permanentlyDelete: ['All users and registrations', 'All database-backed authentication and verification tokens', 'All database-backed sessions'],
        accessTokens: 'Previously issued stateless access JWTs may remain valid until expiration.',
        preserve: ['Schema, migration history and grants', 'Configuration and credentials', 'Images and volumes', 'pgAdmin and Mailpit'],
    });
    verifyTarget(snapshot);
    const state = await ops.startVerifiedDatabase(snapshot, cluster);
    const running = ops.resources();
    if (appsRunning(running) || !same(snapshot.volumes, running.volumes)
        || running.containers.database?.state !== 'running') {
        throw new Error('Local services or volumes changed. Stop the stack and verify the target before retrying.');
    }
    requireSchema(state, cluster);
    if (state.state !== 'ready' || !expectedInitialHistory(state)) {
        throw new Error('Finish the reviewed Managed Local setup with npm run docker:setup before resetting.');
    }
    verifyCheckoutHistory(root, state);
    if (!state.initialObjectsOnly || state.history.length !== 1) {
        throw new Error('The Local schema exceeds the reviewed reset scope. Review table coverage before resetting.');
    }
    await ops.auth(running);
    verifyTarget(running);
    try {
        await ops.reset(running, state);
    } catch {
        throw new Error('Local reset could not be confirmed. Check locks, schema and application data before retrying. The transaction may have committed.');
    }
    try {
        verifyTarget(running);
        if (!same(ops.schema(running), state)) throw new Error('Local schema changed.');
        await ops.auth(running);
    } catch {
        throw new Error('Local reset committed but verification failed. Inspect the installation, migration history and role access before startup.');
    }
    console.log('Managed Local application data cleared. Migration history and role access verified. Run npm run docker:dev.');
    return 0;
}

async function managedDaily(action, ops, managed, root) {
    const snapshot = ops.resources();
    if (action === 'stop') {
        if (snapshot.present) {
            checkedPin(managed, snapshot);
            ops.assertTarget();
            if (!same(snapshot, ops.resources())) throw new Error('Local resources changed before shutdown.');
            ops.stop();
        }
        return 0;
    }
    const cluster = checkedPin(managed, snapshot);
    if (!snapshot.volumes.pgadmin_data || !checkedIntent(managed, cluster)) {
        throw new Error('Managed Local setup is incomplete. Run npm run docker:setup and review any pending steps.');
    }
    const state = await ops.startVerifiedDatabase(snapshot, cluster);
    requireSchema(state, cluster);
    if (state.state !== 'ready' || !expectedInitialHistory(state)) {
        throw new Error('Managed Local schema is not ready. Run npm run docker:setup and review any pending steps.');
    }
    verifyCheckoutHistory(root, state);
    const running = ops.resources();
    ops.runtime(running);
    ops.startApps(running, state);
    return 0;
}

module.exports = { manageSchema, setupAction, runSchema, resetLocal, managedDaily, prepareSchema, reviewedBatch, schemaOperations };
