import dotenv from 'dotenv';
dotenv.config({ path: process.env.ENV_FILE ?? '../../.env' });
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { ENTITIES } from './entities.js';
import { postgresSsl } from './postgres-ssl.js';

const dataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL?.replace(/\?schema=public$/, ''),
  ssl: postgresSsl(),
  entities: ENTITIES,
  synchronize: true,
});

dataSource.initialize()
  .then(() => console.info('Схему PostgreSQL синхронізовано з TypeORM entities.'))
  .catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(async () => { if (dataSource.isInitialized) await dataSource.destroy(); });
