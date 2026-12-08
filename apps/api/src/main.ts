import dotenv from 'dotenv';
dotenv.config({ path: process.env.ENV_FILE ?? '../../.env' });
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  const webOrigin = process.env.WEB_ORIGIN?.replace(/\/+$/, '') ?? 'http://localhost:5173';
  app.enableCors({ origin: webOrigin, credentials: true });
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
