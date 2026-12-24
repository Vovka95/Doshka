import { ConfigurationError } from './config-error';
import { applyMigrations, MigrationOperationError } from './migration-runner';
import {
    compiledManifest,
    parseLocalMigrationScope,
} from './local-migration-scope';

async function main() {
    const [mode, ...extra] = process.argv.slice(2);
    if (process.env.APP_ENV === 'local' && extra.length === 0) {
        if (mode === '--local-manifest') {
            console.log(JSON.stringify(compiledManifest()));
            return;
        }
        if (mode === '--approved-local-batch') {
            const scope = parseLocalMigrationScope(
                process.env.DOSHKA_LOCAL_MIGRATION_SCOPE ?? '',
            );
            const applied = await applyMigrations(
                process.env,
                undefined,
                scope,
            );
            console.log(`Migrations applied: ${applied}`);
            return;
        }
    }
    if (process.argv.length !== 2) {
        throw new MigrationOperationError(
            'Migration command accepts no arguments',
        );
    }
    const applied = await applyMigrations(process.env);
    console.log(`Migrations applied: ${applied}`);
}

void main().catch((error: unknown) => {
    const message =
        error instanceof ConfigurationError ||
        error instanceof MigrationOperationError
            ? error.message
            : 'Migration failed. Verify database state and migration history before retrying.';
    console.error(message);
    process.exitCode = 1;
});
