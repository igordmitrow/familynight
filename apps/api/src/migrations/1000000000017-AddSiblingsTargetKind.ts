import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSiblingsTargetKind1000000000017 implements MigrationInterface {
  name = 'AddSiblingsTargetKind1000000000017';
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TYPE "TargetKind" ADD VALUE IF NOT EXISTS 'SIBLINGS'`);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    // PostgreSQL does not support removing a single enum value safely.
  }
}
