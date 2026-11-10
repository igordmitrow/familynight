import dotenv from 'dotenv';
import { DataSource } from 'typeorm';
import { ENTITIES } from './entities.js';

dotenv.config({ path: process.env.ENV_FILE ?? '../../.env' });

export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL?.replace(/\?schema=public$/, ''),
  entities: ENTITIES,
  migrations: ['src/migrations/*.{ts,js}'],
  synchronize: false,
});
