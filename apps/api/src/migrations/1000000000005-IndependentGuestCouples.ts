import { MigrationInterface, QueryRunner } from 'typeorm';

export class IndependentGuestCouples1000000000005 implements MigrationInterface {
  name = 'IndependentGuestCouples1000000000005';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "GuestCouple" ("id" text PRIMARY KEY, "createdAt" timestamp NOT NULL DEFAULT now())`);
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "GuestCoupleMember" ("id" text PRIMARY KEY, "coupleId" text NOT NULL REFERENCES "GuestCouple"("id") ON DELETE CASCADE, "guestId" text NOT NULL UNIQUE REFERENCES "Guest"("id") ON DELETE CASCADE)`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_GuestCoupleMember_coupleId" ON "GuestCoupleMember" ("coupleId")`);
    await queryRunner.query(`ALTER TABLE "RiddleAssignment" ADD COLUMN IF NOT EXISTS "targetCoupleId" text NULL REFERENCES "GuestCouple"("id") ON DELETE RESTRICT`);

    const eligiblePairs = `
      WITH raw_pairs AS (
        SELECT LEAST("targetGuestIds"[1], "targetGuestIds"[2]) AS first_id,
               GREATEST("targetGuestIds"[1], "targetGuestIds"[2]) AS second_id
        FROM "RiddleAssignment"
        WHERE "targetKind" = 'COUPLE' AND cardinality("targetGuestIds") = 2
          AND "targetGuestIds"[1] <> "targetGuestIds"[2]
      ), pairs AS (SELECT DISTINCT first_id, second_id FROM raw_pairs),
      edges AS (
        SELECT first_id AS guest_id, second_id AS partner_id FROM pairs
        UNION ALL
        SELECT second_id AS guest_id, first_id AS partner_id FROM pairs
      ), unambiguous AS (
        SELECT p.first_id, p.second_id
        FROM pairs p
        WHERE (SELECT count(DISTINCT e.partner_id) FROM edges e WHERE e.guest_id = p.first_id) = 1
          AND (SELECT count(DISTINCT e.partner_id) FROM edges e WHERE e.guest_id = p.second_id) = 1
      )
    `;
    await queryRunner.query(`${eligiblePairs}
      INSERT INTO "GuestCouple" ("id")
      SELECT md5('couple:' || first_id || ':' || second_id) FROM unambiguous
      ON CONFLICT DO NOTHING`);
    await queryRunner.query(`${eligiblePairs}
      INSERT INTO "GuestCoupleMember" ("id", "coupleId", "guestId")
      SELECT md5('member:' || first_id || ':' || second_id || ':' || guest_id),
             md5('couple:' || first_id || ':' || second_id), guest_id
      FROM unambiguous
      CROSS JOIN LATERAL (VALUES (first_id), (second_id)) AS member(guest_id)
      ON CONFLICT ("guestId") DO NOTHING`);
    await queryRunner.query(`${eligiblePairs}
      UPDATE "RiddleAssignment" a
      SET "targetCoupleId" = md5('couple:' || u.first_id || ':' || u.second_id)
      FROM unambiguous u
      WHERE a."targetKind" = 'COUPLE'
        AND cardinality(a."targetGuestIds") = 2
        AND LEAST(a."targetGuestIds"[1], a."targetGuestIds"[2]) = u.first_id
        AND GREATEST(a."targetGuestIds"[1], a."targetGuestIds"[2]) = u.second_id`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "RiddleAssignment" DROP COLUMN IF EXISTS "targetCoupleId"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "GuestCoupleMember"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "GuestCouple"`);
  }
}
