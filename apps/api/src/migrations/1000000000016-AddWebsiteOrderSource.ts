import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddWebsiteOrderSource1000000000016 implements MigrationInterface {
  name = 'AddWebsiteOrderSource1000000000016';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TYPE "OrderSource" ADD VALUE IF NOT EXISTS 'WEBSITE'`);
  }

  async down(): Promise<void> {
    // PostgreSQL does not support removing an enum value without recreating the type.
  }
}
