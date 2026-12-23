import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import type { StartupConfig } from './runtime.config';

export function typeormConfig(
    database: StartupConfig['database'],
): TypeOrmModuleOptions {
    return { ...database, autoLoadEntities: true };
}
