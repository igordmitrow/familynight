import { MigrationInterface, QueryRunner } from 'typeorm';

type MenuSeed = {
  id: string;
  name: string;
  description: string;
  category: string;
  allergens: string[];
  sortOrder: number;
  limitGroup?: string;
  limitUnits?: number;
  perPersonLimit?: number;
};

const items: MenuSeed[] = [
  { id: 'gc-snack-olivye', name: 'Тарталетка «Олів’є»', description: 'Картопля, морква, яйце, варена ковбаса, маринований огірок, зелений горошок, майонез і зелень.', category: 'Закуски', allergens: ['яйця', 'молочні продукти', 'гірчиця', 'можливі сліди глютену'], sortOrder: 1, limitGroup: 'GUEST_CENTER_SNACKS', perPersonLimit: 6 },
  { id: 'gc-snack-chicken-toast', name: 'Тост із курячим паштетом та журавлинним соусом', description: 'Тостовий хліб, курячий паштет, журавлинний соус, яйце й мікрозелень.', category: 'Закуски', allergens: ['яйця', 'молочні продукти', 'глютен'], sortOrder: 2, limitGroup: 'GUEST_CENTER_SNACKS', perPersonLimit: 6 },
  { id: 'gc-snack-sprats', name: 'Канапка зі шпротами', description: 'Житній хліб, шпроти, вершковий сир, маринований огірок і зелень.', category: 'Закуски', allergens: ['риба', 'молочні продукти', 'глютен'], sortOrder: 3, limitGroup: 'GUEST_CENTER_SNACKS', perPersonLimit: 6 },
  { id: 'gc-snack-bruschetta', name: 'Брускета з гуакамоле та чері', description: 'Багет, авокадо / гуакамоле, помідори чері, бальзамічний крем, оливкова олія, лайм і мікрозелень.', category: 'Закуски', allergens: ['глютен', 'можливі сліди сульфітів'], sortOrder: 4, limitGroup: 'GUEST_CENTER_SNACKS', perPersonLimit: 6 },
  { id: 'gc-snack-anchovies', name: 'Канапка з анчоусами', description: 'Житній хліб, паштет із тунця, анчоуси, зелений горошок, фісташки й зелень.', category: 'Закуски', allergens: ['риба', 'горіхи', 'можливі сліди глютену'], sortOrder: 5, limitGroup: 'GUEST_CENTER_SNACKS', perPersonLimit: 6 },
  { id: 'gc-set-appetizer-collection', name: 'Сет «The Appetizer Collection» — повна колекція', description: 'Усі п’ять закусок із меню. Зараховується як 5 закусок у ліміт на людину.', category: 'Закуски', allergens: ['риба', 'яйця', 'молочні продукти', 'гірчиця', 'глютен', 'горіхи', 'можливі сліди сульфітів'], sortOrder: 6, limitGroup: 'GUEST_CENTER_SNACKS', limitUnits: 5, perPersonLimit: 6 },
  { id: 'gc-set-three-no-fish', name: 'Сет «3в1» — без риби', description: 'Тарталетка «Олів’є», тост із курячим паштетом та брускета з гуакамоле. Зараховується як 3 закуски у ліміт на людину.', category: 'Закуски', allergens: ['яйця', 'молочні продукти', 'гірчиця', 'глютен', 'можливі сліди сульфітів'], sortOrder: 7, limitGroup: 'GUEST_CENTER_SNACKS', limitUnits: 3, perPersonLimit: 6 },
  { id: 'gc-cocktail-cantaritos', name: 'Cantaritos', description: 'Джин, апельсиновий, грейпфрутовий і лаймовий соки, Schweppes Pink Grapefruit та лід.', category: 'Коктейлі', allergens: [], sortOrder: 1, limitGroup: 'GUEST_CENTER_COCKTAILS', perPersonLimit: 3 },
  { id: 'gc-cocktail-sapphire', name: 'Sapphire', description: 'Джин, чай анчан, сироп бузини, тонік, лимонний сік та лід.', category: 'Коктейлі', allergens: [], sortOrder: 2, limitGroup: 'GUEST_CENTER_COCKTAILS', perPersonLimit: 3 },
  { id: 'gc-cocktail-stardust', name: 'Stardust', description: 'Пюре маракуї, сік лайма, ванільний сироп, яблучний сік, джин, аквафаба та лід.', category: 'Коктейлі', allergens: [], sortOrder: 3, limitGroup: 'GUEST_CENTER_COCKTAILS', perPersonLimit: 3 },
  { id: 'gc-drink-orange-fresh', name: 'Orange Fresh — апельсиновий фреш', description: 'Свіжовичавлений апельсиновий сік. Без обмеження кількості.', category: 'Напої', allergens: [], sortOrder: 1 },
  { id: 'gc-drink-cola', name: 'Кола', description: 'Безалкогольний газований напій.', category: 'Напої', allergens: [], sortOrder: 2 },
  { id: 'gc-drink-sprite', name: 'Спрайт', description: 'Безалкогольний газований напій.', category: 'Напої', allergens: [], sortOrder: 3 },
  { id: 'gc-drink-tea', name: 'Чай звичайний', description: 'Чай порційний.', category: 'Напої', allergens: [], sortOrder: 4 },
  { id: 'gc-drink-coffee', name: 'Кава звичайна', description: 'Кава.', category: 'Напої', allergens: [], sortOrder: 5 },
  { id: 'gc-teapot-rooibos', name: 'Чай у чайничку — ройбуш', description: 'Ройбуш.', category: 'Напої', allergens: [], sortOrder: 6 },
  { id: 'gc-teapot-anchan', name: 'Чай у чайничку — анчан', description: 'Анчан.', category: 'Напої', allergens: [], sortOrder: 7 },
  { id: 'gc-teapot-peach', name: 'Чай у чайничку — «Персикове зачарування»', description: 'Чай «Персикове зачарування».', category: 'Напої', allergens: [], sortOrder: 8 },
];

export class AddGuestCenterMenuAndLimits1000000000008 implements MigrationInterface {
  name = 'AddGuestCenterMenuAndLimits1000000000008';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "MenuItem" ADD COLUMN IF NOT EXISTS "limitGroup" text NULL`);
    await queryRunner.query(`ALTER TABLE "MenuItem" ADD COLUMN IF NOT EXISTS "limitUnits" integer NOT NULL DEFAULT 1`);
    await queryRunner.query(`ALTER TABLE "MenuItem" ADD COLUMN IF NOT EXISTS "perPersonLimit" integer NULL`);
    for (const item of items) {
      await queryRunner.query(
        `INSERT INTO "MenuItem" ("id", "name", "description", "category", "priceCents", "allergens", "location", "available", "sortOrder", "limitGroup", "limitUnits", "perPersonLimit")
         VALUES ($1, $2, $3, $4, 0, $5, 'GUEST_CENTER', true, $6, $7, $8, $9)
         ON CONFLICT ("id") DO NOTHING`,
        [item.id, item.name, item.description, item.category, item.allergens, item.sortOrder, item.limitGroup ?? null, item.limitUnits ?? 1, item.perPersonLimit ?? null],
      );
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "MenuItem" WHERE "id" LIKE 'gc-%'`);
    await queryRunner.query(`ALTER TABLE "MenuItem" DROP COLUMN IF EXISTS "perPersonLimit"`);
    await queryRunner.query(`ALTER TABLE "MenuItem" DROP COLUMN IF EXISTS "limitUnits"`);
    await queryRunner.query(`ALTER TABLE "MenuItem" DROP COLUMN IF EXISTS "limitGroup"`);
  }
}
