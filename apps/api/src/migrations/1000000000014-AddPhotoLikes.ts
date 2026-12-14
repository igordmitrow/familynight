import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPhotoLikes1000000000014 implements MigrationInterface {
  name = 'AddPhotoLikes1000000000014';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "PhotoLike" (
      "id" text NOT NULL,
      "photoId" text NOT NULL,
      "guestId" text NOT NULL,
      "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
      CONSTRAINT "PK_PhotoLike_id" PRIMARY KEY ("id"),
      CONSTRAINT "FK_PhotoLike_photoId" FOREIGN KEY ("photoId") REFERENCES "PhotoSubmission"("id") ON DELETE CASCADE,
      CONSTRAINT "FK_PhotoLike_guestId" FOREIGN KEY ("guestId") REFERENCES "Guest"("id") ON DELETE CASCADE
    )`);
    await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_PhotoLike_photo_guest" ON "PhotoLike" ("photoId", "guestId")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_PhotoLike_guest" ON "PhotoLike" ("guestId")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "PhotoLike"`);
  }
}
