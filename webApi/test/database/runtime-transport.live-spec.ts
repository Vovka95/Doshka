import { DataSource } from 'typeorm';
import { databaseConfig } from 'src/infrastructure/config/database.config';
import { typeormConfig } from 'src/infrastructure/config/typeorm.config';
import { fixtureTransport, verifyFixtureTransport } from './fixture-transport';

test('Runtime obeys the disposable fixture transport policy', async () => {
    const scenario = fixtureTransport(process.env, 'runtime');
    const database = databaseConfig(process.env, 'runtime', scenario.target);
    const options = typeormConfig(database);
    if (options.type !== 'postgres') {
        throw new Error('Expected Runtime PostgreSQL options.');
    }
    const source = new DataSource({
        ...database,
        ...options,
        connectTimeoutMS: 3000,
    });
    await verifyFixtureTransport(source, scenario);
});
