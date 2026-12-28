const { spawnSync } = require('node:child_process');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseEnv } = require('node:util');
const { installationKey } = require('./local-managed-config.cjs');

const baseServices = ['database', 'doshka_web_api', 'doshka_web_client', 'pgadmin'];
const containerStates = ['created', 'restarting', 'running', 'removing', 'paused', 'exited', 'dead'];
const portSettings = ['PORT', 'FRONTEND_PORT', 'DATABASE_PORT', 'PGADMIN_PORT'];

function inspectSettings(root, envFile, validateSettings, report) {
    if (typeof parseEnv !== 'function') {
        report('BLOCKED', 'Use a Node.js version that provides util.parseEnv.');
        return { ports: [], managed: false };
    }

    let settings;
    try {
        settings = parseEnv(readFileSync(envFile, 'utf8'));
    } catch (error) {
        const message = error.code === 'ENOENT'
            ? 'infrastructure/.env is missing. Use infrastructure/.env.example as the template.'
            : 'infrastructure/.env could not be read or parsed.';
        report('BLOCKED', message);
    }

    const managed = settings && Object.hasOwn(settings, installationKey);
    if (!managed && !existsSync(join(root, 'webApi', '.env.backend'))) {
        report('BLOCKED', 'webApi/.env.backend is absent. Supply the approved Local Runtime configuration.');
    }

    if (!settings) {
        return { ports: [], managed: false };
    }
    try {
        validateSettings(settings);
    } catch (error) {
        report('BLOCKED', error.message);
        return { ports: [], managed: false };
    }
    report('PASS', 'Infrastructure Local settings and configured ports passed validation.');
    if (managed) {
        report('INFO', 'Managed configuration is present. Credential record and provisioning state are unverified.');
    }
    const ports = portSettings.map((key) => [key, settings[key]]);
    if (managed) ports.push(['Mailpit (8025)', '8025']);
    return { ports, managed };
}

function checkVolumes(query, project, volumeNames, report) {
    const existing = new Set(query(['volume', 'ls', '--format', '{{.Name}}']).split('\n'));
    for (const volume of volumeNames) {
        const name = project + '_' + volume;
        if (!existing.has(name)) {
            report('INFO', `${name} is absent.`);
            continue;
        }
        const labels = query([
            'volume', 'inspect', name, '--format',
            '{{index .Labels "com.docker.compose.project"}}|{{index .Labels "com.docker.compose.volume"}}',
        ]);
        if (labels === `${project}|${volume}`) {
            report('PASS', `${name} has the expected Compose labels.`);
        } else {
            report('BLOCKED', `${name} has unexpected Compose labels. Verify volume ownership before using it.`);
        }
    }
}

function checkContainers(query, project, services, report) {
    const records = query([
        'ps', '-a', '--filter', `label=com.docker.compose.project=${project}`, '--format',
        '{{.Label "com.docker.compose.service"}}|{{.State}}|{{.Status}}',
    ]).split('\n').filter(Boolean).map((row) => row.split('|'));

    if (records.some(([service]) => !services.includes(service))) {
        report('BLOCKED', 'The Local project contains an unexpected service. Verify project ownership.');
    }
    for (const service of services) {
        const matches = records.filter(([name]) => name === service);
        if (matches.length === 0) {
            report('INFO', `${service} has no container.`);
            continue;
        }
        if (matches.length !== 1 || !containerStates.includes(matches[0][1])) {
            report('BLOCKED', `${service} has ambiguous container state. Verify project ownership.`);
            continue;
        }
        const [, state, status] = matches[0];
        const health = /\((healthy|unhealthy|health: starting)\)/.exec(status)?.[1];
        report('INFO', `${service} is ${state}${health ? ` (${health})` : ''}.`);
    }
}

function checkPublishedPorts(query, project, ports, report) {
    if (ports.length === 0) {
        return;
    }
    const rows = query(['ps', '--format', '{{.Label "com.docker.compose.project"}}|{{.Ports}}']).split('\n');
    const otherPorts = rows.flatMap((row) => {
        const [owner, published = ''] = row.split('|');
        return owner === project ? [] : [...published.matchAll(/:(\d+)(?:-(\d+))?->\d+(?:-\d+)?\/tcp\b/g)];
    });
    for (const [key, port] of ports) {
        if (otherPorts.some(([, start, end = start]) => Number(start) <= Number(port) && Number(port) <= Number(end))) {
            report('BLOCKED', `${key} is published by a container outside the Local project.`);
        }
    }
}

function doctor({ root, project, volumeNames, envFile, validateSettings, localContext }) {
    let blocked = false;
    const report = (status, message) => {
        if (status === 'BLOCKED') {
            blocked = true;
        }
        console.log(`[${status}] ${message}`);
    };
    const { ports, managed } = inspectSettings(root, envFile, validateSettings, report);
    const dockerEnv = Object.fromEntries(
        ['PATH', 'HOME', 'DOCKER_CONFIG', 'DOCKER_CONTEXT', 'XDG_CONFIG_HOME', 'XDG_RUNTIME_DIR']
            .filter((key) => process.env[key] !== undefined)
            .map((key) => [key, process.env[key]]),
    );
    const query = (args, diagnostic) => {
        const result = spawnSync('docker', args, {
            cwd: root,
            env: dockerEnv,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
            timeout: 5000,
        });
        if (result.error?.code === 'ENOENT') {
            throw new Error('Docker CLI is unavailable. Install it or check PATH.');
        }
        if (result.error || result.status !== 0) {
            throw new Error(diagnostic);
        }
        return result.stdout.trim();
    };

    try {
        const context = localContext((args) => query(args, 'Could not inspect the active Docker context.'));
        const onContext = (args, diagnostic = 'Local Docker resource inventory could not be completed.') =>
            query(['--context', context, ...args], diagnostic);
        onContext(['compose', 'version', '--short'], 'Docker Compose is unavailable. Check the Compose plugin installation.');
        if (onContext(['info', '--format', '{{.OSType}}'], 'The selected Docker daemon is unreachable.') !== 'linux') {
            throw new Error('The selected Docker daemon must use Linux containers.');
        }
        report('PASS', 'Docker Compose and a Linux daemon are reachable through a Local socket.');
        checkVolumes(onContext, project, managed ? [...volumeNames, 'mailpit_data'] : volumeNames, report);
        checkContainers(onContext, project, managed ? [...baseServices, 'mailpit'] : baseServices, report);
        checkPublishedPorts(onContext, project, ports, report);
    } catch (error) {
        report('BLOCKED', error.message);
    }

    report('UNVERIFIED', 'Daemon and volume ownership, host-wide port availability, and database authentication and schema readiness require separate checks.');
    return blocked ? 1 : 0;
}

module.exports = { doctor };
