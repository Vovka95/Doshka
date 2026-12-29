const { createHash, randomBytes, randomUUID } = require('node:crypto');
const {
    closeSync, constants, fstatSync, fsyncSync, linkSync, lstatSync, mkdirSync,
    openSync, readFileSync, readdirSync, realpathSync, rmdirSync, statfsSync, unlinkSync, writeFileSync,
} = require('node:fs');
const { homedir, release } = require('node:os');
const { isAbsolute, join, relative, sep } = require('node:path');
const { parseEnv } = require('node:util');

const installationKey = 'DOSHKA_LOCAL_INSTALLATION_ID';
const reservedBindings = [
    installationKey,
    'DOSHKA_MANAGED_RUNTIME',
    'DOSHKA_DB_ADMIN_SECRET',
    'DOSHKA_PGADMIN_SECRET',
    'DOSHKA_RUNTIME_CONFIG_SECRET',
    'DOSHKA_PGADMIN_PRESET',
    'DOSHKA_LOCAL_MIGRATION_IMAGE',
    'DOSHKA_LOCAL_MIGRATION_SCOPE',
];
const credentialKeys = ['admin', 'migration', 'runtime', 'pgadmin', 'accessSigning', 'refreshSigning'];
const installationPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const secretPattern = /^[A-Za-z0-9_-]{43}$/;
const publicSettings = {
    FRONTEND_PORT: '5173',
    PORT: '4000',
    DATABASE_PORT: '5432',
    DATABASE_NAME: 'doshka_local',
    DATABASE_USERNAME: 'doshka_admin',
    PGADMIN_PORT: '5050',
    PGADMIN_EMAIL: 'pgadmin@example.com',
};

function statIfPresent(path) {
    try {
        return lstatSync(path);
    } catch (error) {
        if (error.code !== 'ENOENT') {
            throw error;
        }
    }
}

function inside(parent, path) {
    const difference = relative(parent, path);
    return !isAbsolute(difference) && difference !== '..' && !difference.startsWith('..' + sep);
}

function protectedDirectory(path, create) {
    if (create) {
        try {
            mkdirSync(path, { mode: 0o700 });
        } catch (error) {
            if (error.code !== 'EEXIST') {
                throw error;
            }
        }
    }
    const stat = statIfPresent(path);
    if (!stat) {
        throw new Error('Managed credential store is missing. Review the Local setup recovery procedure.');
    }
    if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o777) !== 0o700) {
        throw new Error('Unsafe managed store permissions. Use an owner-only directory with mode 0700, without symlinks.');
    }
}

function identityPaths(root, daemon, project, create) {
    const home = realpathSync(homedir());
    const checkout = realpathSync(root);
    const parent = join(home, '.doshka');
    const store = join(parent, 'local');
    if (inside(checkout, store) || inside(store, checkout)) {
        throw new Error('The managed credential store must be separate from the checkout and build context.');
    }
    const homeStat = lstatSync(home);
    if (!homeStat.isDirectory() || homeStat.uid !== process.getuid() || (homeStat.mode & 0o022) !== 0) {
        throw new Error('Unsafe home directory ownership or permissions for the managed credential store.');
    }
    if (process.platform === 'linux' && /microsoft/i.test(release())
        && (inside('/mnt', home) || statfsSync(home).type === 0x01021997)) {
        throw new Error('Use a home directory on the WSL 2 Linux filesystem for managed credentials.');
    }
    protectedDirectory(parent, create);
    protectedDirectory(store, create);

    const fingerprint = createHash('sha256').update(JSON.stringify([daemon, project])).digest('hex');
    return {
        checkout,
        store,
        recordPath: join(store, fingerprint + '.json'),
        lockPath: join(store, 'setup.lock'),
    };
}

function publishFile(path, contents) {
    const temporary = path + '.' + randomUUID() + '.tmp';
    let fd;
    try {
        fd = openSync(temporary, 'wx', 0o600);
        if ((fstatSync(fd).mode & 0o777) !== 0o600) {
            throw new Error('The filesystem cannot create owner-only files with mode 0600.');
        }
        writeFileSync(fd, contents);
        fsyncSync(fd);
        linkSync(temporary, path);
    } catch (error) {
        if (error.code === 'EEXIST') {
            throw new Error('Local configuration appeared concurrently. No existing file was overwritten.');
        }
        throw error;
    } finally {
        if (fd !== undefined) {
            closeSync(fd);
            unlinkSync(temporary);
        }
    }
}

function readProtectedFile(path) {
    const stat = statIfPresent(path);
    if (!stat?.isFile() || stat.uid !== process.getuid() || (stat.mode & 0o777) !== 0o600) {
        throw new Error('Unsafe managed credential file. Expected a regular owner-only file with mode 0600.');
    }
    const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
        const opened = fstatSync(fd);
        if (!opened.isFile() || opened.uid !== process.getuid() || (opened.mode & 0o777) !== 0o600
            || opened.dev !== stat.dev || opened.ino !== stat.ino) {
            throw new Error('Unsafe managed credential file. Expected a regular owner-only file with mode 0600.');
        }
        return readFileSync(fd, 'utf8');
    } finally {
        closeSync(fd);
    }
}

function readRecord(path) {
    const contents = readProtectedFile(path);
    let record;
    try {
        record = JSON.parse(contents);
    } catch {
        throw new Error('Managed credential record is incomplete or invalid. Recover it through the operator procedure.');
    }
    const values = credentialKeys.map((key) => record?.credentials?.[key]);
    if (record?.version !== 1 || !installationPattern.test(record.id)
        || values.some((value) => typeof value !== 'string' || !secretPattern.test(value))
        || new Set(values).size !== values.length) {
        throw new Error('Managed credential record is incomplete or invalid. Recover it through the operator procedure.');
    }
    return record;
}

// Only the locked setup caller can establish Docker eligibility and obtain approval.
// Keep the old cluster pin until the other checkpoints have been archived and removed.
function recoveryFiles(recordPath, store, managed) {
    const { record } = managed;
    const directory = join(store, 'recovery');
    const marker = recordPath + '.recovery';
    const names = ['provision-intent', 'migration-intent', 'cluster-id'];
    const digest = text => createHash('sha256').update(text).digest('hex');
    const invalid = () => new Error('Invalid Local recovery archive. Preserve the installation for operator review.');

    function current() {
        managed.verify();
        const checkpoints = {};
        for (const name of names) {
            const file = recordPath + '.' + name;
            if (statIfPresent(file)) checkpoints[name] = readProtectedFile(file).trim();
        }
        return checkpoints;
    }

    function pending() {
        if (!statIfPresent(marker)) return undefined;
        const [id, hash, ...extra] = readProtectedFile(marker).trim().split(' ');
        if (!installationPattern.test(id) || extra.length) throw invalid();
        protectedDirectory(directory, false);
        const bytes = readProtectedFile(join(directory, id + '.json'));
        if (digest(bytes) !== hash) throw invalid();
        let saved;
        try {
            saved = JSON.parse(bytes);
        } catch {
            throw invalid();
        }
        if (saved?.id !== id || !saved.checkpoints || !pinnedCluster(saved.checkpoints)) throw invalid();
        return saved;
    }

    function pinnedCluster(checkpoints) {
        const [cluster, volume, ...extra] = checkpoints['cluster-id']?.split('\n') ?? [];
        if (checkpoints['provision-intent'] === record.id && /^\d+$/.test(cluster) && !extra.length
            && /^\d{4}-\d{2}-\d{2}T[^|]+\|local\|db_data\|/.test(volume)
            && volume.endsWith(`|local|db_data|${record.project}|${record.id}`)) return cluster;
    }

    function snapshot() {
        if (pending()) throw new Error('A Local recovery is pending. Resume it through setup.');
        const checkpoints = current();
        const cluster = pinnedCluster(checkpoints);
        const receipt = checkpoints['migration-intent'];
        let migration;
        if (receipt !== undefined) {
            try {
                migration = JSON.parse(receipt);
            } catch {
                throw invalid();
            }
        }
        if (!cluster || (receipt !== undefined && (migration?.installation !== record.id || migration.cluster !== cluster))
            || Object.values(record.credentials).some(secret => JSON.stringify(checkpoints).includes(secret))) {
            throw new Error('Invalid Local recovery checkpoints. Preserve the installation for operator review.');
        }
        return checkpoints;
    }

    function verifyPending(saved) {
        if (!saved || JSON.stringify(pending()) !== JSON.stringify(saved)) throw invalid();
    }

    function resume(saved) {
        verifyPending(saved);
        const remaining = current();
        // A partial removal must be an exact suffix of the original ordered checkpoints.
        const entries = names.filter(name => Object.hasOwn(saved.checkpoints, name));
        const suffix = entries.slice(entries.length - Object.keys(remaining).length);
        if (suffix.length !== Object.keys(remaining).length
            || suffix.some(name => remaining[name] !== saved.checkpoints[name])) {
            throw new Error('Local recovery checkpoints changed. Preserve the installation for operator review.');
        }
        for (const name of suffix) unlinkSync(recordPath + '.' + name);
        return saved;
    }

    function archive(expected, pgAdminVolume = null) {
        const checkpoints = snapshot();
        if (JSON.stringify(checkpoints) !== JSON.stringify(expected)) {
            throw new Error('Local recovery checkpoints changed after approval. Run setup again.');
        }
        const id = randomUUID();
        if (pgAdminVolume !== null && (typeof pgAdminVolume !== 'string'
            || !pgAdminVolume.endsWith(`|local|pgadmin_data|${record.project}|${record.id}`))) throw invalid();
        const saved = { id, checkpoints, pgAdminVolume };
        const bytes = JSON.stringify(saved) + '\n';
        protectedDirectory(directory, true);
        publishFile(join(directory, id + '.json'), bytes);
        publishFile(marker, id + ' ' + digest(bytes) + '\n');
        return resume(saved);
    }

    function finish(saved) {
        verifyPending(saved);
        const checkpoints = current();
        const cluster = pinnedCluster(checkpoints);
        if (!cluster || cluster === pinnedCluster(saved.checkpoints)) {
            throw new Error('Verify the replacement PostgreSQL cluster before completing recovery.');
        }
        unlinkSync(marker);
    }

    return { snapshot, pending, archive, resume, finish };
}

async function withProvisioningRecord({ root, envFile, daemon, project }, operation) {
    const settings = readLocalSettings(envFile);
    if (!settings || !Object.hasOwn(settings, installationKey) || legacyFilesPresent(root)) {
        throw new Error('Managed configuration is required. Use config-only setup for a fresh target or keep the manual workflow.');
    }
    validateManagedSettings(settings);
    const { checkout, store, recordPath, lockPath } = identityPaths(root, daemon, project, false);
    acquireLock(lockPath);
    try {
        const record = readRecord(recordPath);
        verifyRecord(record, checkout, daemon, project, settings[installationKey]);
        const checkpoint = (name) => {
            const file = recordPath + '.' + name;
            return {
                read: () => statIfPresent(file) ? readProtectedFile(file).trim() : undefined,
                write: (value) => publishFile(file, value + '\n'),
            };
        };
        const managed = {
            settings, record,
            intent: checkpoint('provision-intent'),
            cluster: checkpoint('cluster-id'),
            migrationIntent: checkpoint('migration-intent'),
            verify() {
                const current = readLocalSettings(envFile);
                if (!current || legacyFilesPresent(root)
                    || JSON.stringify(current) !== JSON.stringify(settings)
                    || JSON.stringify(readRecord(recordPath)) !== JSON.stringify(record)) {
                    throw new Error('Managed configuration or credential record changed. Stop and verify the Local installation.');
                }
            },
        };
        managed.recovery = recoveryFiles(recordPath, store, managed);
        return await operation(managed);
    } finally {
        rmdirSync(lockPath);
    }
}

function acquireLock(lockPath) {
    try {
        mkdirSync(lockPath, { mode: 0o700 });
    } catch (error) {
        if (error.code === 'EEXIST') {
            throw new Error('Managed setup is locked by another run or a stale lock. Verify the previous run before recovery.');
        }
        throw error;
    }
}

function verifyRecord(record, checkout, daemon, project, id = record.id) {
    if (record.checkout !== checkout || record.daemon !== daemon || record.project !== project
        || record.database !== publicSettings.DATABASE_NAME || record.id !== id) {
        throw new Error('Conflicting managed Local installation. Verify the checkout, daemon, and project with the operator.');
    }
}

function legacyFilesPresent(root) {
    return ['webApi/.env.backend', 'webApi/.env.migration', 'webClient/.env.frontend']
        .some((file) => statIfPresent(join(root, file)));
}

function readLocalSettings(envFile) {
    const stat = statIfPresent(envFile);
    if (!stat) return undefined;
    if (!stat.isFile()) {
        throw new Error('infrastructure/.env must be a regular file. Review the Local configuration before continuing.');
    }
    try {
        return parseEnv(readFileSync(envFile, 'utf8'));
    } catch {
        throw new Error('Could not read or parse infrastructure/.env. Review the Local configuration before continuing.');
    }
}

function validateManagedSettings(settings) {
    if (!installationPattern.test(settings[installationKey])
        || Object.entries(publicSettings).some(([key, value]) => settings[key] !== value)
        || Object.keys(settings).some((key) => key !== installationKey && !Object.hasOwn(publicSettings, key))) {
        throw new Error('Managed Local configuration is inconsistent. Review the operator recovery procedure.');
    }
}

function prepareManaged({ root, envFile, daemon, project, checkFresh }) {
    const existing = readLocalSettings(envFile);
    if ((existing && !Object.hasOwn(existing, installationKey)) || legacyFilesPresent(root)) {
        throw new Error('Existing manual Local configuration was left unchanged. Use the manual workflow.');
    }
    if (existing) {
        validateManagedSettings(existing);
        const { checkout, recordPath } = identityPaths(root, daemon, project, false);
        if (!statIfPresent(recordPath)) {
            throw new Error('Managed credential record is missing. Do not regenerate it. Review the operator recovery procedure.');
        }
        verifyRecord(readRecord(recordPath), checkout, daemon, project, existing[installationKey]);
        return;
    }

    checkFresh();
    const { checkout, store, recordPath, lockPath } = identityPaths(root, daemon, project, true);
    acquireLock(lockPath);
    try {
        if (readLocalSettings(envFile) || legacyFilesPresent(root)) {
            throw new Error('Local configuration appeared concurrently. No existing file was overwritten.');
        }
        checkFresh();
        // Serialize discovery and publication across daemon targets for this checkout.
        for (const file of readdirSync(store)) {
            if (/^[0-9a-f]{64}\.json$/.test(file)) {
                const candidate = join(store, file);
                if (candidate !== recordPath && readRecord(candidate).checkout === checkout) {
                    throw new Error('This checkout already has a managed record for a different Docker target. Retry on the original verified daemon and project, or use the operator recovery procedure.');
                }
            }
        }
        let record;
        if (statIfPresent(recordPath)) {
            record = readRecord(recordPath);
            verifyRecord(record, checkout, daemon, project);
        } else {
            record = {
                version: 1,
                id: randomUUID(),
                checkout,
                daemon,
                project,
                database: publicSettings.DATABASE_NAME,
                credentials: Object.fromEntries(credentialKeys.map((key) => [key, randomBytes(32).toString('base64url')])),
            };
            publishFile(recordPath, JSON.stringify(record) + '\n');
        }
        const settings = { ...publicSettings, [installationKey]: record.id };
        publishFile(envFile, Object.entries(settings).map(([key, value]) => `${key}=${value}\n`).join(''));
    } finally {
        rmdirSync(lockPath);
    }
}

function managedBindings(record, purpose) {
    const keys = record.credentials;
    const database = record.database;
    if (purpose === 'migration') {
        return { MIGRATION_DATABASE_URL: `postgresql://doshka_migration:${keys.migration}@database:5432/${database}` };
    }
    if (purpose !== 'runtime') {
        throw new Error('Unsupported managed credential consumer.');
    }
    return {
        DOSHKA_DB_ADMIN_SECRET: keys.admin,
        DOSHKA_PGADMIN_SECRET: keys.pgadmin,
        DOSHKA_RUNTIME_CONFIG_SECRET: [
            `DATABASE_URL=postgresql://doshka_runtime:${keys.runtime}@database:5432/${database}`,
            'DATABASE_SSL=false',
            'DATABASE_SYNCHRONIZE=false',
            'FRONTEND_ORIGIN=http://localhost:5173',
            'COOKIE_SECURE=false',
            `JWT_SECRET=${keys.accessSigning}`,
            `JWT_REFRESH_SECRET=${keys.refreshSigning}`,
            'JWT_EXPIRES_IN=15m',
            'JWT_REFRESH_EXPIRES_IN=24h',
            'MAIL_MODE=capture',
            'EMAIL_FROM=sender@example.invalid',
        ].join('\n') + '\n',
    };
}

module.exports = { installationKey, reservedBindings, managedBindings, prepareManaged, validateManagedSettings, withProvisioningRecord };
