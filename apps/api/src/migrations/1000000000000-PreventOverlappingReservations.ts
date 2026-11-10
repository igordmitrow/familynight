import { MigrationInterface, QueryRunner } from 'typeorm';

export class PreventOverlappingReservations1000000000000 implements MigrationInterface {
  name = 'PreventOverlappingReservations1000000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS btree_gist');
    await queryRunner.query(`
      ALTER TABLE "Reservation"
      ADD CONSTRAINT "EX_Reservation_active_table_time_overlap"
      EXCLUDE USING gist (
        "tableId" WITH =,
        tsrange("startsAt", "endsAt", '[)') WITH &&
      )
      WHERE ("status" IN ('PENDING', 'CONFIRMED'))
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "Reservation" DROP CONSTRAINT "EX_Reservation_active_table_time_overlap"');
  }
}
