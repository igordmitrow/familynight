import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPhotoPreviewKey1000000000041 implements MigrationInterface {
  name = 'AddPhotoPreviewKey1000000000041';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "PhotoSubmission" ADD COLUMN "previewObjectKey" text`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "PhotoSubmission" DROP COLUMN "previewObjectKey"`);
  }
}
