import { MigrationInterface, QueryRunner } from 'typeorm';

export class AssignDiningSeats1000000000004 implements MigrationInterface {
  name = 'AssignDiningSeats1000000000004';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "Reservation" ADD COLUMN IF NOT EXISTS "seatNumbers" integer[] NOT NULL DEFAULT '{}'`);
    await queryRunner.query(`
      WITH ordered AS (
        SELECT "id", "tableId", "guests",
          COALESCE(SUM("guests") OVER (PARTITION BY "tableId" ORDER BY "startsAt" NULLS FIRST, "id" ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0) AS previous_seats
        FROM "Reservation"
        WHERE "status" IN ('PENDING', 'CONFIRMED')
      )
      UPDATE "Reservation" r
      SET "seatNumbers" = ARRAY(
        SELECT gs.seat FROM generate_series(o.previous_seats + 1, o.previous_seats + o."guests") AS gs(seat)
      )
      FROM ordered o
      WHERE o."id" = r."id" AND cardinality(r."seatNumbers") = 0
    `);
    await queryRunner.query(`ALTER TABLE "Reservation" ALTER COLUMN "startsAt" DROP NOT NULL`);
    await queryRunner.query(`ALTER TABLE "Reservation" ALTER COLUMN "endsAt" DROP NOT NULL`);
    await queryRunner.query(`UPDATE "Reservation" SET "status" = 'CONFIRMED' WHERE "status" = 'PENDING'`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`UPDATE "Reservation" SET "startsAt" = NOW() WHERE "startsAt" IS NULL`);
    await queryRunner.query(`UPDATE "Reservation" SET "endsAt" = "startsAt" + interval '2 hours' WHERE "endsAt" IS NULL`);
    await queryRunner.query(`ALTER TABLE "Reservation" ALTER COLUMN "startsAt" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "Reservation" ALTER COLUMN "endsAt" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "Reservation" DROP COLUMN IF EXISTS "seatNumbers"`);
  }
}
