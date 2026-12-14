import { MigrationInterface, QueryRunner } from "typeorm";

const previousNumberByOriginalNumber = [2, 1, 3, 7, 4, 6, 8, 9, 12, 15, 10, 11, 13, 18, 14, 16, 17, 5];
const newNumberByOriginalNumber = [6, 1, 2, 7, 8, 9, 10, 11, 12, 15, 16, 17, 13, 18, 14, 3, 4, 5];

export class AdjustDiningTableOrder1000000000012 implements MigrationInterface {
  name = "AdjustDiningTableOrder1000000000012";

  private async applyLabels(queryRunner: QueryRunner, labels: number[]): Promise<void> {
    for (let index = 0; index < labels.length; index += 1) {
      const oldNumber = index + 1;
      const id = oldNumber === 1 ? "demo-dining-table-1" : `dining-floor-${String(oldNumber).padStart(2, "0")}`;
      const label = `Стіл ${String(labels[index]).padStart(2, "0")}`;
      await queryRunner.query(`UPDATE "DiningTable" SET "label" = $2 WHERE "id" = $1`, [id, label]);
    }
  }

  async up(queryRunner: QueryRunner): Promise<void> {
    await this.applyLabels(queryRunner, newNumberByOriginalNumber);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await this.applyLabels(queryRunner, previousNumberByOriginalNumber);
  }
}
