import type { DatabasePolicy } from 'src/infrastructure/config/database.config';

export function fixtureMigrationSource(target: DatabasePolicy) {
    let source:
        | (typeof import('src/infrastructure/config/typeorm-data-source'))['default']
        | undefined;
    jest.isolateModules(() => {
        const configuration = jest.requireActual<
            typeof import('src/infrastructure/config/migration.config')
        >('src/infrastructure/config/migration.config');
        // Keep real validation and supply the isolated Test policy at its injection point.
        const validate = configuration.migrationConfig;
        const binding = jest
            .spyOn(configuration, 'migrationConfig')
            .mockImplementation((input) => validate(input, target));
        try {
            source = jest.requireActual<
                typeof import('src/infrastructure/config/typeorm-data-source')
            >('src/infrastructure/config/typeorm-data-source').default;
        } finally {
            binding.mockRestore();
        }
    });
    if (!source) throw new Error('Could not load the Migration data source.');
    // The transport check needs only the connection, with no entity or migration discovery.
    return source.setOptions({
        entities: [],
        migrations: [],
        connectTimeoutMS: 3000,
    });
}
