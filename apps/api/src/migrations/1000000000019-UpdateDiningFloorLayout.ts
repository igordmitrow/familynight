import { MigrationInterface, QueryRunner } from "typeorm";

const activeIdsByNewNumber = [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 2, 3, 16];
const removedIds = ["dining-floor-17", "dining-floor-18", "demo-dining-table-1", "dining-floor-13", "dining-floor-15"];

export class UpdateDiningFloorLayout1000000000019 implements MigrationInterface {
  name = "UpdateDiningFloorLayout1000000000019";

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const [index, oldNumber] of activeIdsByNewNumber.entries()) {
      const id = `dining-floor-${String(oldNumber).padStart(2, "0")}`;
      await queryRunner.query(`UPDATE "DiningTable" SET "label" = $2, "active" = TRUE WHERE "id" = $1`, [id, `Стіл ${String(index + 1).padStart(2, "0")}`]);
    }
    await queryRunner.query(`UPDATE "DiningTable" SET "active" = FALSE WHERE "id" = ANY($1)`, [removedIds]);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const originalLabels = new Map<number, number>([[4, 7], [5, 8], [6, 9], [7, 10], [8, 11], [9, 12], [10, 15], [11, 16], [12, 17], [14, 18], [2, 1], [3, 2], [16, 3]]);
    for (const [oldNumber, labelNumber] of originalLabels) {
      const id = `dining-floor-${String(oldNumber).padStart(2, "0")}`;
      await queryRunner.query(`UPDATE "DiningTable" SET "label" = $2 WHERE "id" = $1`, [id, `Стіл ${String(labelNumber).padStart(2, "0")}`]);
    }
    await queryRunner.query(`UPDATE "DiningTable" SET "label" = $2, "active" = TRUE WHERE "id" = $1`, ["demo-dining-table-1", "Стіл 06"]);
    await queryRunner.query(`UPDATE "DiningTable" SET "label" = $2, "active" = TRUE WHERE "id" = $1`, ["dining-floor-13", "Стіл 13"]);
    await queryRunner.query(`UPDATE "DiningTable" SET "label" = $2, "active" = TRUE WHERE "id" = $1`, ["dining-floor-15", "Стіл 14"]);
    await queryRunner.query(`UPDATE "DiningTable" SET "label" = $2, "active" = TRUE WHERE "id" = $1`, ["dining-floor-17", "Стіл 04"]);
    await queryRunner.query(`UPDATE "DiningTable" SET "label" = $2, "active" = TRUE WHERE "id" = $1`, ["dining-floor-18", "Стіл 05"]);
  }
}
