const { resolve } = require('node:path');

const approvedSpecs = new Set([
    'test/database/fixture-mail-proof.spec.ts',
    'test/database/fixture-transport.spec.ts',
    'test/database/live-target.spec.ts',
    'test/database/migration-transition.live-spec.ts',
    'test/database/migration-transport.live-spec.ts',
    'test/database/migration.live-spec.ts',
    'test/database/runtime-transport.live-spec.ts',
    'test/database/runtime.live-spec.ts',
]);

async function runFixtureSpec(
    args,
    runJest = (options) => require('jest').run(options),
) {
    if (args.length !== 1 || !approvedSpecs.has(args[0])) {
        throw new Error(
            'Select exactly one approved PostgreSQL fixture spec path.',
        );
    }

    await runJest([
        '--config',
        resolve(__dirname, 'jest-live.config.cjs'),
        '--runInBand',
        '--runTestsByPath',
        resolve(__dirname, '../..', args[0]),
    ]);
}

if (require.main === module) {
    runFixtureSpec(process.argv.slice(2)).catch((error) => {
        console.error(error.message);
        process.exitCode = 1;
    });
}

module.exports = { runFixtureSpec };
