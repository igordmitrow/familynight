import { MigrationInterface, QueryRunner } from 'typeorm';

const items = [
  {
    id: 'dinner-snack-borodinsky',
    name: 'Бородинський хліб із салом з кокоса',
    description: null,
    category: 'Закуски',
    sortOrder: 1,
    allergens: ['глютен', 'кокос'],
  },
  {
    id: 'dinner-snack-salmon-canape',
    name: 'Канапка з лососем',
    description: null,
    category: 'Закуски',
    sortOrder: 2,
    allergens: ['риба', 'можливий глютен'],
  },
  {
    id: 'dinner-snack-prosciutto-roll',
    name: 'Рол із прошуто, грушею та руколою',
    description: null,
    category: 'Закуски',
    sortOrder: 3,
    allergens: ['можливі молочні продукти'],
  },
  {
    id: 'dinner-main-gnocchi-meatballs',
    name: 'Картопляні ньокі з мітболами та карамелізованими овочами',
    description: null,
    category: 'Основна страва',
    sortOrder: 4,
    allergens: ['можливий глютен', 'можливі яйця', 'можливі молочні продукти'],
  },
  {
    id: 'dinner-dessert-mille-feuille',
    name: 'Мілфей',
    description: null,
    category: 'Десерт',
    sortOrder: 5,
    allergens: ['глютен', 'молочні продукти', 'яйця'],
  },
] as const;

export class AddFamilyDinnerMenu1000000000013 implements MigrationInterface {
  name = 'AddFamilyDinnerMenu1000000000013';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`UPDATE "MenuItem" SET "available" = false WHERE "id" IN ('demo-menu-varenyky', 'demo-menu-borshch', 'demo-menu-cutlet', 'demo-menu-honeycake', 'demo-menu-cheesecake')`);
    for (const item of items) {
      await queryRunner.query(
        `INSERT INTO "MenuItem" ("id", "name", "description", "category", "priceCents", "allergens", "location", "available", "sortOrder")
         VALUES ($1, $2, $3, $4, 0, $5, 'DINING_HALL', true, $6)
         ON CONFLICT ("id") DO UPDATE SET "name" = EXCLUDED."name", "description" = EXCLUDED."description", "category" = EXCLUDED."category", "allergens" = EXCLUDED."allergens", "location" = EXCLUDED."location", "available" = true, "sortOrder" = EXCLUDED."sortOrder"`,
        [item.id, item.name, item.description, item.category, item.allergens, item.sortOrder],
      );
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "MenuItem" WHERE "id" LIKE 'dinner-%'`);
    await queryRunner.query(`UPDATE "MenuItem" SET "available" = true WHERE "id" IN ('demo-menu-varenyky', 'demo-menu-borshch', 'demo-menu-cutlet', 'demo-menu-honeycake', 'demo-menu-cheesecake')`);
  }
}
