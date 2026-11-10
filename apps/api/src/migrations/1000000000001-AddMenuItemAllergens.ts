import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMenuItemAllergens1000000000001 implements MigrationInterface {
  name = 'AddMenuItemAllergens1000000000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "MenuItem" ADD COLUMN IF NOT EXISTS "allergens" text[] NULL');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "MenuItem" DROP COLUMN IF EXISTS "allergens"');
  }
}
