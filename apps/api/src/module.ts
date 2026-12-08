import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ENTITIES } from './entities.js';
import { DatabaseService } from './database.service.js';
import { GuestAuthService } from './guest-auth.service.js';
import { GuestAuthController, GuestCodeAdminController, HealthController } from './controllers.js';
import { PhotoModerationController, PhotosController } from './photos.controller.js';
import { CafeOperationsController, PublicMenuController, QROrdersController } from './cafe.controller.js';
import { ReservationAdminController, ReservationsController } from './reservations.controller.js';
import { PublicScheduleController, ScheduleAdminController } from './schedule.controller.js';
import { ImageStoreService } from './image-store.service.js';
import { PushController, PushService } from './push.controller.js';
import { postgresSsl } from './postgres-ssl.js';

@Module({
  imports: [TypeOrmModule.forRootAsync({ useFactory: () => ({ type: 'postgres' as const, url: process.env.DATABASE_URL?.replace(/\?schema=public$/, ''), ssl: postgresSsl(), entities: ENTITIES, synchronize: process.env.TYPEORM_SYNCHRONIZE === 'true' }) }), ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 1000 }])],
  controllers: [HealthController, GuestAuthController, GuestCodeAdminController, PhotosController, PhotoModerationController, PublicMenuController, QROrdersController, CafeOperationsController, ReservationsController, ReservationAdminController, PublicScheduleController, ScheduleAdminController, PushController],
  providers: [DatabaseService, GuestAuthService, ImageStoreService, PushService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
