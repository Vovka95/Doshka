const local = {
    environment: 'local',
    host: 'database',
    port: 5432,
    database: 'doshka_local',
    tls: false,
    allowRequireMode: false,
} as const;

export const localDatabasePolicy = Object.freeze({
    runtime: Object.freeze({
        ...local,
        purpose: 'runtime',
        username: 'doshka_runtime',
    } as const),
    migration: Object.freeze({
        ...local,
        purpose: 'migration',
        username: 'doshka_migration',
    } as const),
});
