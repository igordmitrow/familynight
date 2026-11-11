import { MigrationInterface, QueryRunner } from 'typeorm';

export class InteractiveDiningFloor1000000000003 implements MigrationInterface {
  name = 'InteractiveDiningFloor1000000000003';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "Reservation" ADD COLUMN IF NOT EXISTS "guestNames" text[] NOT NULL DEFAULT '{}'`);
    await queryRunner.query(`
      UPDATE "Reservation" r
      SET "guestNames" = CASE
        WHEN r."guests" = 1 THEN ARRAY[g."displayName"]::text[]
        ELSE ARRAY[g."displayName"]::text[] || ARRAY(SELECT 'Гість ' || gs.n FROM generate_series(2, r."guests") AS gs(n))
      END
      FROM "Guest" g
      WHERE g."id" = r."guestId" AND cardinality(r."guestNames") = 0
    `);
    await queryRunner.query(`ALTER TABLE "Reservation" DROP CONSTRAINT IF EXISTS "EX_Reservation_active_table_time_overlap"`);

    const tables = [
      ['demo-dining-table-1', 'Стіл 01'],
      ...Array.from({ length: 13 }, (_, index) => [`dining-floor-${String(index + 2).padStart(2, '0')}`, `Стіл ${String(index + 2).padStart(2, '0')}`]),
    ];
    for (const [id, label] of tables) {
      await queryRunner.query(
        `INSERT INTO "DiningTable" ("id", "label", "capacity", "active") VALUES ($1, $2, 10, TRUE)
         ON CONFLICT ("id") DO UPDATE SET "label" = EXCLUDED."label", "capacity" = 10, "active" = TRUE`,
        [id, label],
      );
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "Reservation" DROP COLUMN IF EXISTS "guestNames"`);
  }
}
