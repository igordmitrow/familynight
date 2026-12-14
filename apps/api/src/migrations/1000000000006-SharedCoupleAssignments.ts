import { MigrationInterface, QueryRunner } from 'typeorm';

export class SharedCoupleAssignments1000000000006 implements MigrationInterface {
  name = 'SharedCoupleAssignments1000000000006';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "RiddleAssignment" ADD COLUMN IF NOT EXISTS "ownerCoupleId" text NULL REFERENCES "GuestCouple"("id") ON DELETE RESTRICT`);
    const ranked = `
      WITH ranked AS (
        SELECT cm."coupleId", a."id" AS assignment_id,
          row_number() OVER (PARTITION BY cm."coupleId" ORDER BY a."active" DESC, a."updatedAt" DESC, a."id") AS position
        FROM "GuestCoupleMember" cm
        JOIN "RiddleAssignment" a ON a."guestId" = cm."guestId"
      )
    `;
    await queryRunner.query(`${ranked}
      UPDATE "PhotoSubmission" photo
      SET "assignmentId" = winner.assignment_id
      FROM ranked winner, ranked duplicate
      WHERE winner."coupleId" = duplicate."coupleId"
        AND winner.position = 1 AND duplicate.position > 1
        AND photo."assignmentId" = duplicate.assignment_id`);
    await queryRunner.query(`${ranked}
      DELETE FROM "RiddleAssignment" a
      USING ranked duplicate
      WHERE a."id" = duplicate.assignment_id AND duplicate.position > 1`);
    await queryRunner.query(`${ranked}
      UPDATE "RiddleAssignment" a
      SET "ownerCoupleId" = ranked."coupleId"
      FROM ranked
      WHERE a."id" = ranked.assignment_id AND ranked.position = 1`);
    await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_RiddleAssignment_ownerCoupleId" ON "RiddleAssignment" ("ownerCoupleId") WHERE "ownerCoupleId" IS NOT NULL`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_RiddleAssignment_ownerCoupleId"`);
    await queryRunner.query(`ALTER TABLE "RiddleAssignment" DROP COLUMN IF EXISTS "ownerCoupleId"`);
  }
}
