const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { runFixtureSpec } = require('./run-fixture-spec.cjs');

const offline = 'test/database/live-target.spec.ts';
const migration = 'test/database/migration.live-spec.ts';
const migrationTransition = 'test/database/migration-transition.live-spec.ts';

test('rejects missing, unknown, multiple and option arguments before Jest', async () => {
    const unexpectedDiscovery = () => assert.fail('Jest must not start');
    for (const args of [
        [],
        ['test/database/unknown.live-spec.ts'],
        [offline, migration],
        ['--listTests'],
        [offline, '--listTests'],
        ['test/database/../database/live-target.spec.ts'],
    ]) {
        await assert.rejects(
            () => runFixtureSpec(args, unexpectedDiscovery),
            /^Error: Select exactly one approved PostgreSQL fixture spec path\.$/,
        );
    }
});

test('passes only the selected fixture spec and fixed options to Jest', async () => {
    for (const spec of [offline, migration, migrationTransition]) {
        const calls = [];
        await runFixtureSpec([spec], (args) => calls.push(args));
        assert.deepEqual(calls, [
            [
                '--config',
                resolve(__dirname, 'jest-live.config.cjs'),
                '--runInBand',
                '--runTestsByPath',
                resolve(__dirname, '../..', spec),
            ],
        ]);
    }
});
