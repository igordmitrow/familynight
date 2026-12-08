import dotenv from 'dotenv';
dotenv.config({ path: process.env.ENV_FILE ?? '../../.env' });
import { createHash } from 'node:crypto';
import { DataSource } from 'typeorm';
import { CafeHours, CafeTable, DiningTable, ENTITIES, Guest, MenuItem, RiddleAssignment, ScheduleItem, TargetKind, VenueMap } from './entities.js';
import { postgresSsl } from './postgres-ssl.js';

const source = new DataSource({ type: 'postgres', url: process.env.DATABASE_URL?.replace(/\?schema=public$/, ''), ssl: postgresSsl(), entities: ENTITIES, synchronize: false });
const hash = (code: string) => createHash('sha256').update(code).digest('hex');

async function upsertGuest(displayName: string, code: string) {
  const repo = source.getRepository(Guest); const accessCodeHash = hash(code);
  let guest = await repo.findOneBy({ accessCodeHash });
  if (!guest) guest = repo.create({ displayName, accessCodeHash });
  guest.displayName = displayName; guest.codeActive = true; return repo.save(guest);
}
async function main() {
  await source.initialize();
  const guestOne = await upsertGuest('Демо Гостя', 'DEMO-ALINA'); const guestTwo = await upsertGuest('Демо Друг', 'DEMO-MAX');
  const assignments = source.getRepository(RiddleAssignment);
  for (const [guest, target, text] of [[guestOne, guestTwo, 'У нього є людина, з якою вони ділять усі найкращі родинні спогади.'], [guestTwo, guestOne, 'Знайди гостю, яка вже знає, як починається ця демо-загадка.']] as const) {
    let assignment = await assignments.findOneBy({ guestId: guest.id });
    if (!assignment) assignment = assignments.create({ guestId: guest.id });
    assignment.riddleText = text; assignment.targetKind = TargetKind.PERSON; assignment.targetGuestIds = [target.id]; assignment.active = true; await assignments.save(assignment);
  }
  const menu = source.getRepository(MenuItem);
  const menuRows = [
    { id: 'demo-menu-varenyky', name: 'Вареники з картоплею', description: 'Зі шкварками та сметаною', category: 'З кухні з любов’ю', priceCents: 16500, sortOrder: 1, allergens: ['глютен', 'молоко'] },
    { id: 'demo-menu-borshch', name: 'Борщ український', description: 'З пампушкою та часниковим маслом', category: 'З кухні з любов’ю', priceCents: 18500, sortOrder: 2, allergens: ['глютен', 'молоко'] },
    { id: 'demo-menu-cutlet', name: 'Котлета по-домашньому', description: 'З картопляним пюре', category: 'З кухні з любов’ю', priceCents: 21000, sortOrder: 3, allergens: ['глютен', 'яйця', 'молоко'] },
    { id: 'demo-menu-honeycake', name: 'Медівник', description: 'Заварний крем, трішки дитинства', category: 'До кави', priceCents: 12500, sortOrder: 4, allergens: ['глютен', 'яйця', 'молоко', 'мед'] },
    { id: 'demo-menu-cheesecake', name: 'Сирник родинний', description: 'З вишневим соусом', category: 'До кави', priceCents: 14500, sortOrder: 5, allergens: ['глютен', 'яйця', 'молоко'] },
  ];
  for (const row of menuRows) await menu.save(menu.create({ ...(await menu.findOneBy({ id: row.id })), ...row }));
  const cafe = source.getRepository(CafeTable); let cafeTable = await cafe.findOneBy({ qrToken: 'DEMO-QR-HALL-01' });
  if (!cafeTable) cafeTable = cafe.create({ id: 'demo-cafe-table-1', qrToken: 'DEMO-QR-HALL-01', label: 'Зала · стіл 1', zone: 'Велика зала' });
  cafeTable.label = 'Зала · стіл 1'; cafeTable.zone = 'Велика зала'; cafeTable.active = true; await cafe.save(cafeTable);
  const dining = source.getRepository(DiningTable);
  const floorTables = [
    ['demo-dining-table-1', 'Стіл 01'],
    ...Array.from({ length: 13 }, (_, index) => [`dining-floor-${String(index + 2).padStart(2, '0')}`, `Стіл ${String(index + 2).padStart(2, '0')}`]),
  ];
  for (const [id, label] of floorTables) {
    let table = await dining.findOneBy({ id });
    if (!table) table = dining.create({ id, label, capacity: 10 });
    table.label = label; table.capacity = 10; table.active = true; await dining.save(table);
  }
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
