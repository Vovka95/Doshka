import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import type { RuntimeConfig } from './runtime.config';

export function typeormConfig(
    database: RuntimeConfig['database'],
): TypeOrmModuleOptions {
    return {
        ...database,
        installExtensions: false,
        migrationsRun: false,
        autoLoadEntities: true,
    };
}
