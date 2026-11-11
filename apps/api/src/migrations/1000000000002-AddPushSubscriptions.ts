import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPushSubscriptions1000000000002 implements MigrationInterface {
  name = 'AddPushSubscriptions1000000000002';
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "PushSubscription" ("id" text PRIMARY KEY, "guestId" text NOT NULL REFERENCES "Guest"("id") ON DELETE CASCADE, "endpoint" text NOT NULL UNIQUE, "p256dh" text NOT NULL, "auth" text NOT NULL, "createdAt" timestamp NOT NULL DEFAULT now())`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_PushSubscription_guestId" ON "PushSubscription" ("guestId")`);
  }
  async down(queryRunner: QueryRunner): Promise<void> { await queryRunner.query(`DROP TABLE IF EXISTS "PushSubscription"`); }
}
