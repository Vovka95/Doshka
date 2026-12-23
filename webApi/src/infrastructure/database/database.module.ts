import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DATABASE_CONFIG } from '../config/application-config.module';
import { typeormConfig } from '../config/typeorm.config';

@Module({
    imports: [
        TypeOrmModule.forRootAsync({
            inject: [DATABASE_CONFIG],
            useFactory: typeormConfig,
        }),
    ],
    exports: [TypeOrmModule],
})
export class DatabaseModule {}
