import { MigrationInterface, QueryRunner } from 'typeorm';

export class GuestLogins1000000000009 implements MigrationInterface {
  name = 'GuestLogins1000000000009';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "Guest" ADD COLUMN IF NOT EXISTS "login" text`);
    await queryRunner.query(`UPDATE "Guest" SET "login" = 'guest-' || substr(md5("id"), 1, 12) WHERE "login" IS NULL`);
    await queryRunner.query(`ALTER TABLE "Guest" ALTER COLUMN "login" SET NOT NULL`);
    await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_Guest_login" ON "Guest" ("login")`);
    await queryRunner.query(`ALTER TABLE "Guest" ALTER COLUMN "accessCodeHash" DROP NOT NULL`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`UPDATE "Guest" SET "accessCodeHash" = 'legacy-' || md5("id") WHERE "accessCodeHash" IS NULL`);
    await queryRunner.query(`ALTER TABLE "Guest" ALTER COLUMN "accessCodeHash" SET NOT NULL`);
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_Guest_login"`);
    await queryRunner.query(`ALTER TABLE "Guest" DROP COLUMN IF EXISTS "login"`);
  }
}
