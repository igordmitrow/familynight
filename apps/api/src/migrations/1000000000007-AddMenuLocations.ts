import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMenuLocations1000000000007 implements MigrationInterface {
  name = 'AddMenuLocations1000000000007';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "MenuItem" ADD COLUMN IF NOT EXISTS "location" text NOT NULL DEFAULT 'DINING_HALL'`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "MenuItem" DROP COLUMN IF EXISTS "location"`);
  }
}
