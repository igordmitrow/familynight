import dotenv from 'dotenv';
dotenv.config({ path: process.env.ENV_FILE ?? '../../.env' });
import { createHash } from 'node:crypto';
import { DataSource } from 'typeorm';
import { CafeHours, CafeTable, DiningTable, ENTITIES, Guest, MenuItem, RiddleAssignment, ScheduleItem, TargetKind, VenueMap } from './entities.js';
import { postgresSsl } from './postgres-ssl.js';

const source = new DataSource({ type: 'postgres', url: process.env.DATABASE_URL?.replace(/\?schema=public$/, ''), ssl: postgresSsl(), entities: ENTITIES, synchronize: false });
const hash = (code: string) => createHash('sha256').update(code).digest('hex');

async function upsertGuest(displayName: string, code: string, login: string) {
  const repo = source.getRepository(Guest); const accessCodeHash = hash(code);
  let guest = await repo.findOneBy({ accessCodeHash });
  if (!guest) guest = await repo.findOneBy({ login });
  if (!guest) guest = repo.create({ login, displayName, accessCodeHash: null });
  guest.login = login; guest.displayName = displayName; guest.accessCodeHash = null; guest.codeActive = true; return repo.save(guest);
}
async function main() {
  await source.initialize();
  const guestOne = await upsertGuest('Демо Гостя', 'DEMO-ALINA', 'demo-alina'); const guestTwo = await upsertGuest('Демо Друг', 'DEMO-MAX', 'demo-max');
  const assignments = source.getRepository(RiddleAssignment);
  for (const [guest, target, text] of [[guestOne, guestTwo, 'У нього є людина, з якою вони ділять усі найкращі родинні спогади.'], [guestTwo, guestOne, 'Знайди гостю, яка вже знає, як починається ця демо-загадка.']] as const) {
    let assignment = await assignments.findOneBy({ guestId: guest.id });
    if (!assignment) assignment = assignments.create({ guestId: guest.id });
    assignment.riddleText = text; assignment.targetKind = TargetKind.PERSON; assignment.targetGuestIds = [target.id]; assignment.active = true; await assignments.save(assignment);
  }
  const menu = source.getRepository(MenuItem);
  const menuRows = [
    { id: 'dinner-snack-borodinsky', name: 'Бородинський хліб із салом з кокоса', description: null, category: 'Закуски', priceCents: 0, sortOrder: 1, allergens: ['глютен', 'кокос'], location: 'DINING_HALL' },
    { id: 'dinner-snack-salmon-canape', name: 'Канапка з лососем', description: null, category: 'Закуски', priceCents: 0, sortOrder: 2, allergens: ['риба', 'можливий глютен'], location: 'DINING_HALL' },
    { id: 'dinner-snack-prosciutto-roll', name: 'Рол із прошуто, грушею та руколою', description: null, category: 'Закуски', priceCents: 0, sortOrder: 3, allergens: ['можливі молочні продукти'], location: 'DINING_HALL' },
    { id: 'dinner-main-gnocchi-meatballs', name: 'Картопляні ньокі з мітболами та карамелізованими овочами', description: null, category: 'Основна страва', priceCents: 0, sortOrder: 4, allergens: ['можливий глютен', 'можливі яйця', 'можливі молочні продукти'], location: 'DINING_HALL' },
    { id: 'dinner-dessert-mille-feuille', name: 'Мілфей', description: null, category: 'Десерт', priceCents: 0, sortOrder: 5, allergens: ['глютен', 'молочні продукти', 'яйця'], location: 'DINING_HALL' },
  ];
  for (const row of menuRows) await menu.save(menu.create({ ...(await menu.findOneBy({ id: row.id })), ...row }));
  await menu.update(['demo-menu-varenyky', 'demo-menu-borshch', 'demo-menu-cutlet', 'demo-menu-honeycake', 'demo-menu-cheesecake'], { available: false });
  const cafe = source.getRepository(CafeTable); let cafeTable = await cafe.findOneBy({ qrToken: 'DEMO-QR-HALL-01' });
  if (!cafeTable) cafeTable = cafe.create({ id: 'demo-cafe-table-1', qrToken: 'DEMO-QR-HALL-01', label: 'Кав’ярня · стіл 1', zone: 'Гостьовий центр' });
  cafeTable.label = 'Кав’ярня · стіл 1'; cafeTable.zone = 'Гостьовий центр'; cafeTable.active = true; await cafe.save(cafeTable);
  const dining = source.getRepository(DiningTable);
  const floorTableIds = [4, 5, 6, 7, 8, 9, 16, 10, 11, 12, 14, 2, 3];
  const floorTables: [string, string][] = floorTableIds.map((oldNumber, index) => [
    `dining-floor-${String(oldNumber).padStart(2, '0')}`,
    `Стіл ${String(index + 1).padStart(2, '0')}`,
  ]);
  for (const [id, label] of floorTables) {
    let table = await dining.findOneBy({ id });
    if (!table) table = dining.create({ id, label, capacity: 10 });
    table.label = label; table.capacity = 10; table.active = true; await dining.save(table);
  }
  await dining.update(
    ['demo-dining-table-1', 'dining-floor-13', 'dining-floor-15', 'dining-floor-17', 'dining-floor-18'],
    { active: false },
  );
  const schedule = source.getRepository(ScheduleItem);
  const program = [
    ['demo-schedule-1600', 'Зустрічаємось', 'Вітання, кава та перші обійми.', '2026-11-07T14:00:00.000Z', 'Вхід'],
    ['demo-schedule-1700', 'За спільним столом', 'Вечеря і родинні історії.', '2026-11-07T15:00:00.000Z', 'Їдальня'],
    ['demo-schedule-1830', 'Знайди свою людину', 'Час загадок, знайомств і фотозон.', '2026-11-07T16:30:00.000Z', 'Велика зала'],
    ['demo-schedule-2000', 'Музика, танці, спогади', 'Вечір продовжується — не поспішай.', '2026-11-07T18:00:00.000Z', 'Велика зала'],
  ] as const;
  for (const [sortOrder, [id, title, description, startsAt, location]] of program.entries()) await schedule.save(schedule.create({ ...(await schedule.findOneBy({ id })), id, title, description, startsAt: new Date(startsAt), location, sortOrder }));
  const hours = source.getRepository(CafeHours); const hourRow = await hours.findOneBy({ id: 'main' }) ?? hours.create({ id: 'main' }); hourRow.openAt = '16:00'; hourRow.closeAt = '21:00'; await hours.save(hourRow);
  const maps = source.getRepository(VenueMap); const map = await maps.findOneBy({ id: 'main' }) ?? maps.create({ id: 'main' }); map.title = 'Схема гостьового центру'; await maps.save(map);
  console.info('Демо-дані FamilyNight створені або оновлені.');
}
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => { if (source.isInitialized) await source.destroy(); });
