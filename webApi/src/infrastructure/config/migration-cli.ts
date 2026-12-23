import { ConfigurationError } from './config-error';
import { applyMigrations, MigrationOperationError } from './migration-runner';

async function main() {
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
