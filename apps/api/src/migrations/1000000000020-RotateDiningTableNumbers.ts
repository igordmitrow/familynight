import { MigrationInterface, QueryRunner } from "typeorm";

const tableIdsByNewNumber = [4, 5, 6, 7, 8, 9, 16, 10, 11, 12, 14, 2, 3];

export class RotateDiningTableNumbers1000000000020 implements MigrationInterface {
  name = "RotateDiningTableNumbers1000000000020";

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const [index, oldNumber] of tableIdsByNewNumber.entries()) {
      const id = `dining-floor-${String(oldNumber).padStart(2, "0")}`;
      await queryRunner.query(`UPDATE "DiningTable" SET "label" = $2 WHERE "id" = $1`, [id, `Стіл ${String(index + 1).padStart(2, "0")}`]);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const [index, oldNumber] of tableIdsByNewNumber.entries()) {
      const previousNumber = index < 6 ? index + 1 : index === 6 ? 13 : index;
      const id = `dining-floor-${String(oldNumber).padStart(2, "0")}`;
      await queryRunner.query(`UPDATE "DiningTable" SET "label" = $2 WHERE "id" = $1`, [id, `Стіл ${String(previousNumber).padStart(2, "0")}`]);
    }
  }
}
