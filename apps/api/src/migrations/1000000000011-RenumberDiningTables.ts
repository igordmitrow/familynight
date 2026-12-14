import { MigrationInterface, QueryRunner } from "typeorm";

const newNumberByOldNumber = [2, 1, 3, 7, 4, 6, 8, 9, 12, 15, 10, 11, 13, 18, 14, 16, 17, 5];

export class RenumberDiningTables1000000000011 implements MigrationInterface {
  name = "RenumberDiningTables1000000000011";

  async up(queryRunner: QueryRunner): Promise<void> {
    for (let index = 0; index < newNumberByOldNumber.length; index += 1) {
      const oldNumber = index + 1;
      const id = oldNumber === 1 ? "demo-dining-table-1" : `dining-floor-${String(oldNumber).padStart(2, "0")}`;
      const label = `Стіл ${String(newNumberByOldNumber[index]).padStart(2, "0")}`;
      await queryRunner.query(`UPDATE "DiningTable" SET "label" = $2 WHERE "id" = $1`, [id, label]);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (let oldNumber = 1; oldNumber <= newNumberByOldNumber.length; oldNumber += 1) {
      const id = oldNumber === 1 ? "demo-dining-table-1" : `dining-floor-${String(oldNumber).padStart(2, "0")}`;
      const label = `Стіл ${String(oldNumber).padStart(2, "0")}`;
      await queryRunner.query(`UPDATE "DiningTable" SET "label" = $2 WHERE "id" = $1`, [id, label]);
    }
  }
}
