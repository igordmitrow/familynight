import dotenv from 'dotenv';
import { DataSource } from 'typeorm';
import { ENTITIES } from './entities.js';
import { postgresSsl } from './postgres-ssl.js';

dotenv.config({ path: process.env.ENV_FILE ?? '../../.env' });

export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL?.replace(/\?schema=public$/, ''),
  ssl: postgresSsl(),
  entities: ENTITIES,
  migrations: ['src/migrations/*.{ts,js}'],
  migrationsTransactionMode: 'each',
  synchronize: false,
});
