import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { migrationConfig } from './migration.config';

const { database } = migrationConfig(process.env);

export default new DataSource({
    ...database,
    installExtensions: false,
    migrationsRun: false,
    entities: ['dist/**/*.entity.js'],
    migrations: ['dist/migrations/*.js'],
});
