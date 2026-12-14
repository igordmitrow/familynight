import { MigrationInterface, QueryRunner } from 'typeorm';

export class AllowPhotosWithoutRiddle1000000000015 implements MigrationInterface {
  name = 'AllowPhotosWithoutRiddle1000000000015';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "PhotoSubmission" ALTER COLUMN "assignmentId" DROP NOT NULL`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "PhotoSubmission" WHERE "assignmentId" IS NULL`);
    await queryRunner.query(`ALTER TABLE "PhotoSubmission" ALTER COLUMN "assignmentId" SET NOT NULL`);
  }
}
