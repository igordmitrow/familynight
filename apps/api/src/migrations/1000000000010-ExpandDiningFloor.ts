import { MigrationInterface, QueryRunner } from "typeorm";

export class ExpandDiningFloor1000000000010 implements MigrationInterface {
  name = "ExpandDiningFloor1000000000010";

  async up(queryRunner: QueryRunner): Promise<void> {
    for (let number = 15; number <= 18; number += 1) {
      const label = `Стіл ${String(number).padStart(2, "0")}`;
      const id = `dining-floor-${String(number).padStart(2, "0")}`;
      await queryRunner.query(
        `INSERT INTO "DiningTable" ("id", "label", "capacity", "active") VALUES ($1, $2, 10, TRUE)
         ON CONFLICT ("id") DO UPDATE SET "label" = EXCLUDED."label", "capacity" = 10, "active" = TRUE`,
        [id, label],
      );
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "DiningTable" SET "active" = FALSE WHERE "id" IN ($1, $2, $3, $4)`,
      ["dining-floor-15", "dining-floor-16", "dining-floor-17", "dining-floor-18"],
    );
  }
}
