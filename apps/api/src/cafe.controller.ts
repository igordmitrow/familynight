import { BadRequestException, Body, Controller, ForbiddenException, Get, Headers, NotFoundException, Param, Patch, Post, Req, UnauthorizedException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { In, Not } from 'typeorm';
import { Request } from 'express';
import { GuestAuthService } from './guest-auth.service.js';
import { DatabaseService } from './database.service.js';
import { CafeTable, Guest, MenuItem, Order, OrderItem, OrderSource, OrderStatus, Reservation, ReservationStatus } from './entities.js';
import { PushService } from './push.controller.js';
import { guestFullName, GuestIdentityRecord, normalizeGuestIdentity, resolveGuestIdentity } from './guest-identities.js';
import { areWebsiteOrdersOpen, isDiningMenuReleased } from './riddle-release.js';

type RequestedItem = { menuItemId: string; quantity: number };
function validateOrder(items: RequestedItem[]) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 30) throw new BadRequestException('Додайте від 1 до 30 позицій.');
  if (items.some((item) => !item || typeof item.menuItemId !== 'string' || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20)) throw new BadRequestException('Перевірте склад і кількість позицій.');
  if (new Set(items.map((item) => item.menuItemId)).size !== items.length) throw new BadRequestException('Об’єднайте однакові позиції в один рядок.');
}
async function buildOrder(db: DatabaseService, data: Partial<Order>, requested: RequestedItem[], requiredLocation?: string, limitedGuestId?: string, limitedGuestName?: string) {
  return db.dataSource.transaction(async (manager) => {
    const menuRepo = manager.getRepository(MenuItem); const orderRepo = manager.getRepository(Order); const itemRepo = manager.getRepository(OrderItem);
    const ids = requested.map((x) => x.menuItemId); const query = menuRepo.createQueryBuilder('m').where('m.id IN (:...ids)', { ids }).andWhere('m.available = true');
    if (requiredLocation) query.andWhere('m.location = :location', { location: requiredLocation });
    const menu = await query.getMany();
    if (menu.length !== requested.length) throw new BadRequestException('Одна з позицій більше недоступна. Оновіть меню.');
    const byId = new Map(menu.map((x) => [x.id, x]));
    if (limitedGuestName) {
      const lockKey = limitedGuestId ? `guest:${limitedGuestId}` : `name:${normalizeGuestIdentity(limitedGuestName)}`;
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [lockKey]);
      const consumedRows = await itemRepo.createQueryBuilder('oi')
        .innerJoin('oi.order', 'o')
        .innerJoin('oi.menuItem', 'm')
        .select('m.limitGroup', 'groupKey')
        .addSelect('SUM(oi.quantity * m.limitUnits)', 'units')
        .where(limitedGuestId ? 'o.guestId = :guestId' : 'LOWER(BTRIM(o.guestName)) = :guestName', limitedGuestId ? { guestId: limitedGuestId } : { guestName: normalizeGuestIdentity(limitedGuestName) })
        .andWhere('o.status != :cancelled', { cancelled: OrderStatus.CANCELLED })
        .andWhere('m.limitGroup IS NOT NULL')
        .groupBy('m.limitGroup')
        .getRawMany<{ groupKey: string; units: string }>();
      const consumed = new Map(consumedRows.map((row) => [row.groupKey, Number(row.units)]));
      const requestedUnits = new Map<string, { units: number; limit: number }>();
      for (const item of requested) {
        const menuItem = byId.get(item.menuItemId)!;
        if (!menuItem.limitGroup || !menuItem.perPersonLimit) continue;
        const group = requestedUnits.get(menuItem.limitGroup) ?? { units: 0, limit: menuItem.perPersonLimit };
        group.units += item.quantity * menuItem.limitUnits;
        requestedUnits.set(menuItem.limitGroup, group);
      }
      const groupLabels: Record<string, string> = { GUEST_CENTER_SNACKS: 'Закуски', GUEST_CENTER_COCKTAILS: 'Коктейлі' };
      for (const [group, requestedGroup] of requestedUnits) {
        const alreadyOrdered = consumed.get(group) ?? 0;
        if (alreadyOrdered + requestedGroup.units > requestedGroup.limit) {
          throw new BadRequestException(`Ліміт «${groupLabels[group] ?? group}» для ${limitedGuestName.trim()} — ${requestedGroup.limit} на людину. Уже замовлено: ${alreadyOrdered}; у цьому замовленні: ${requestedGroup.units}.`);
        }
      }
    }
    const order = await orderRepo.save(orderRepo.create(data));
    const items = requested.map((x) => { const m = byId.get(x.menuItemId)!; return itemRepo.create({ orderId: order.id, menuItemId: m.id, itemName: m.name, unitPriceCents: m.priceCents, quantity: x.quantity }); });
    await itemRepo.save(items);
    return { order, items };
  });
}

@Controller('menu')
export class PublicMenuController {
  constructor(private readonly db: DatabaseService) {}
  @Get() list() { return this.db.repo(MenuItem).find({ where: isDiningMenuReleased() ? { available: true } : [{ available: true, location: 'GUEST_CENTER' }], order: { sortOrder: 'ASC', name: 'ASC' }, select: { id: true, name: true, description: true, category: true, allergens: true, location: true, priceCents: true, limitGroup: true, limitUnits: true, perPersonLimit: true } }); }
  @Get('qr') qrList() { return isDiningMenuReleased() ? this.db.repo(MenuItem).find({ where: { available: true, location: 'DINING_HALL' }, order: { sortOrder: 'ASC', name: 'ASC' }, select: { id: true, name: true, description: true, category: true, allergens: true, location: true } }) : Promise.resolve([]); }
}

@Controller('orders')
export class QROrdersController {
  constructor(private readonly db: DatabaseService, private readonly auth: GuestAuthService) {}
  @Get('mine') async mine(@Req() request: Request) {
    const guestId = await this.auth.guestIdFromRequest(request);
    return this.db.repo(Order).find({ where: { guestId }, order: { createdAt: 'DESC' }, relations: { items: true } });
  }
  @Get('limits') async limits(@Req() request: Request) {
    const guestId = await this.auth.guestIdFromRequest(request);
    const rows = await this.db.repo(OrderItem).createQueryBuilder('oi')
      .innerJoin('oi.order', 'o')
      .innerJoin('oi.menuItem', 'm')
      .select('m.limitGroup', 'groupKey')
      .addSelect('SUM(oi.quantity * m.limitUnits)', 'units')
      .where('o.guestId = :guestId', { guestId })
      .andWhere('o.status != :cancelled', { cancelled: OrderStatus.CANCELLED })
      .andWhere('m.limitGroup IS NOT NULL')
      .groupBy('m.limitGroup')
      .getRawMany<{ groupKey: string; units: string }>();
    return Object.fromEntries(rows.map((row) => [row.groupKey, Number(row.units)]));
  }
  @Post('website') async websiteOrder(@Req() request: Request, @Body() body: { location?: string; note?: string; items?: RequestedItem[] }) {
    const guestId = await this.auth.guestIdFromRequest(request);
    if (!areWebsiteOrdersOpen()) throw new ForbiddenException('Самостійне замовлення на сайті відкриється 19 грудня об 11:00 за київським часом.');
    if (!['GUEST_CENTER', 'DINING_HALL'].includes(body?.location ?? '') || (body.note?.length ?? 0) > 500) throw new BadRequestException('Перевірте місце замовлення та примітки.');
    if (body.location === 'DINING_HALL' && !isDiningMenuReleased()) throw new ForbiddenException('Меню їдальні відкриється 19 грудня о 17:00 за київським часом.');
    validateOrder(body.items ?? []);
    const guest = await this.db.repo(Guest).findOneBy({ id: guestId });
    if (!guest) throw new UnauthorizedException();
    const guestName = guestFullName(guest);
    let tableLabel = 'Гостьовий центр';
    if (body.location === 'DINING_HALL') {
      const reservation = await this.db.repo(Reservation).createQueryBuilder('r')
        .innerJoinAndSelect('r.table', 'table')
        .where('r.status IN (:...statuses)', { statuses: [ReservationStatus.PENDING, ReservationStatus.CONFIRMED] })
        .andWhere('(r.guestId = :guestId OR :guestName = ANY(r.guestNames))', { guestId, guestName })
        .orderBy('CASE WHEN r.guestId = :guestId THEN 0 ELSE 1 END', 'ASC')
        .addOrderBy('r.id', 'ASC')
        .getOne();
      if (!reservation) throw new BadRequestException({ statusCode: 400, message: 'Щоб замовити з меню їдальні, спершу забронюйте місце.', code: 'DINING_RESERVATION_REQUIRED' });
      tableLabel = reservation.table.label;
    }
    const { order, items } = await buildOrder(this.db, { guestId, tableId: null, guestName, tableLabel, source: OrderSource.WEBSITE, note: body.note?.trim() || null }, body.items!, body.location, guestId, guestName);
    return { id: order.id, tableLabel: order.tableLabel, status: order.status, createdAt: order.createdAt, items: items.map(({ itemName, unitPriceCents, quantity }) => ({ itemName, unitPriceCents, quantity })), message: 'Замовлення передано персоналу.' };
  }
  @Get('table/:token') async table(@Param('token') token: string) {
    const table = await this.db.repo(CafeTable).findOne({ where: { qrToken: token, active: true }, select: { label: true, zone: true } });
    if (!table) throw new BadRequestException('QR-код не активний. Зверніться до персоналу.'); return table;
  }
  @Post('qr') async create(@Req() request: Request, @Body() body: { tableToken?: string; guestName?: string; note?: string; items?: RequestedItem[] }) {
    if (!isDiningMenuReleased()) throw new ForbiddenException('Меню їдальні відкриється 19 грудня о 17:00 за київським часом.');
    if (!body?.tableToken || !body.guestName?.trim() || body.guestName.trim().length > 100 || (body.note?.length ?? 0) > 500) throw new BadRequestException('Вкажіть стіл, ім’я та коректні примітки.');
    validateOrder(body.items ?? []);
    const table = await this.db.repo(CafeTable).findOneBy({ qrToken: body.tableToken, active: true });
    if (!table) throw new BadRequestException('Цей QR-код столу більше не активний.');
    const sessionGuestId = await this.auth.optionalGuestIdFromRequest(request);
    const guests = await this.db.repo(Guest).find({ select: { id: true, login: true, displayName: true, familyName: true } }) as GuestIdentityRecord[];
    const matched = sessionGuestId ? guests.find((guest) => guest.id === sessionGuestId) : resolveGuestIdentity(guests, body.guestName.trim());
    const guestName = matched ? guestFullName(matched) : body.guestName.trim();
    const guestId = matched?.id ?? null;
    const { order, items } = await buildOrder(this.db, { guestId, guestName, tableId: table.id, tableLabel: table.label, source: OrderSource.QR, note: body.note?.trim() || null }, body.items!, 'DINING_HALL');
    return { id: order.id, tableLabel: order.tableLabel, status: order.status, createdAt: order.createdAt, items: items.map(({ itemName, unitPriceCents, quantity }) => ({ itemName, unitPriceCents, quantity })), message: 'Замовлення передано персоналу. Оплату приймають на місці.' };
  }
}

@Controller('organizer')
export class CafeOperationsController {
  constructor(private readonly auth: GuestAuthService, private readonly db: DatabaseService, private readonly push: PushService) {}
  @Get('menu') async organizerMenu(@Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    return this.db.repo(MenuItem).find({ order: { sortOrder: 'ASC', name: 'ASC' } });
  }
  @Get('menu/limits') async menuLimits(@Req() request: Request, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    const guestName = typeof request.query.guestName === 'string' ? request.query.guestName.trim().replace(/\s+/g, ' ') : '';
    if (!guestName || guestName.length > 100) return { GUEST_CENTER_SNACKS: 0, GUEST_CENTER_COCKTAILS: 0 };
    const guests = await this.db.repo(Guest).find({ select: { id: true, login: true, displayName: true, familyName: true } }) as GuestIdentityRecord[];
    const matched = resolveGuestIdentity(guests, guestName);
    const rows = await this.db.repo(OrderItem).createQueryBuilder('oi')
      .innerJoin('oi.order', 'o')
      .innerJoin('oi.menuItem', 'm')
      .select('m.limitGroup', 'groupKey')
      .addSelect('SUM(oi.quantity * m.limitUnits)', 'units')
      .where(matched ? 'o.guestId = :guestId' : 'LOWER(BTRIM(o.guestName)) = LOWER(:guestName)', matched ? { guestId: matched.id } : { guestName })
      .andWhere('o.status != :cancelled', { cancelled: OrderStatus.CANCELLED })
      .andWhere('m.limitGroup IS NOT NULL')
      .groupBy('m.limitGroup')
      .getRawMany<{ groupKey: string; units: string }>();
    return { GUEST_CENTER_SNACKS: 0, GUEST_CENTER_COCKTAILS: 0, ...Object.fromEntries(rows.map((row) => [row.groupKey, Number(row.units)])) };
  }
  @Get('orders') async orders(@Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    return this.db.repo(Order).find({ where: { status: Not(In([OrderStatus.SERVED, OrderStatus.CANCELLED])) }, order: { createdAt: 'ASC' }, relations: { items: true } });
  }
  @Post('menu') async createMenuItem(@Body() body: { name?: string; description?: string; category?: string; priceCents?: number; location?: string }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    if (!body?.name?.trim() || !body.category?.trim() || body.name.length > 100 || body.category.length > 100 || !Number.isInteger(body.priceCents) || body.priceCents! < 0 || (body.description?.length ?? 0) > 500) throw new BadRequestException('Перевірте назву, категорію, ціну в копійках і опис.');
    const location = body.location ?? 'DINING_HALL';
    if (!['GUEST_CENTER', 'DINING_HALL'].includes(location)) throw new BadRequestException('Невідома локація меню.');
    const repo = this.db.repo(MenuItem); return repo.save(repo.create({ name: body.name.trim(), category: body.category.trim(), description: body.description?.trim() || null, priceCents: body.priceCents!, location }));
  }
  @Patch('menu/:id') async editMenuItem(@Param('id') id: string, @Body() body: { name?: string; description?: string; category?: string; priceCents?: number; available?: boolean; location?: string }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    const data: Partial<MenuItem> = {};
    if (body?.name !== undefined) { if (!body.name.trim() || body.name.length > 100) throw new BadRequestException('Перевірте назву.'); data.name = body.name.trim(); }
    if (body?.category !== undefined) { if (!body.category.trim() || body.category.length > 100) throw new BadRequestException('Перевірте категорію.'); data.category = body.category.trim(); }
    if (body?.description !== undefined) { if (body.description.length > 500) throw new BadRequestException('Опис задовгий.'); data.description = body.description.trim() || null; }
    if (body?.priceCents !== undefined) { if (!Number.isInteger(body.priceCents) || body.priceCents < 0) throw new BadRequestException('Ціна має бути цілим числом у копійках.'); data.priceCents = body.priceCents; }
    if (body?.available !== undefined) data.available = body.available;
    if (body?.location !== undefined) { if (!['GUEST_CENTER', 'DINING_HALL'].includes(body.location)) throw new BadRequestException('Невідома локація меню.'); data.location = body.location; }
    const repo = this.db.repo(MenuItem); const item = await repo.findOneBy({ id }); if (!item) throw new NotFoundException('Позицію меню не знайдено.');
    Object.assign(item, data); return repo.save(item);
  }
  @Post('orders/waiter') async waiterOrder(@Body() body: { guestName?: string; tableLabel?: string; note?: string; items?: RequestedItem[]; location?: string }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    if (!body?.guestName?.trim() || body.guestName.length > 100 || (body.note?.length ?? 0) > 500) throw new BadRequestException('Вкажіть ім’я гостя та коректні примітки.');
    validateOrder(body.items ?? []);
    const guestIdentifier = body.guestName.trim().replace(/\s+/g, ' ');
    const location = body.location ?? 'DINING_HALL';
    if (!['GUEST_CENTER', 'DINING_HALL'].includes(location)) throw new BadRequestException('Невідома локація меню.');
    const tableLabel = body.tableLabel?.trim();
    if (location === 'DINING_HALL' && (!tableLabel || tableLabel.length > 50)) throw new BadRequestException('Вкажіть стіл або зону їдальні.');
    if (location === 'GUEST_CENTER' && (tableLabel?.length ?? 0) > 50) throw new BadRequestException('Назва столу або зони задовга.');
    const guestList = await this.db.repo(Guest).find({ select: { id: true, login: true, displayName: true, familyName: true } }) as GuestIdentityRecord[];
    const matched = resolveGuestIdentity(guestList, guestIdentifier);
    if (location === 'GUEST_CENTER' && !matched) throw new BadRequestException('Для замовлення в Гостьовому центрі оберіть гостя за логіном або зареєстрованим ім’ям та прізвищем.');
    const guestName = matched ? guestFullName(matched) : guestIdentifier;
    const { order, items } = await buildOrder(this.db, { guestId: matched?.id ?? null, guestName, tableLabel: location === 'GUEST_CENTER' ? 'Гостьовий центр' : tableLabel!, source: OrderSource.WAITER, note: body.note?.trim() || null }, body.items!, location, location === 'GUEST_CENTER' ? matched!.id : undefined, guestName);
    return { ...order, items };
  }
  @Patch('orders/:id/status') async setStatus(@Param('id') id: string, @Body() body: { status?: OrderStatus }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    if (!body?.status || !Object.values(OrderStatus).includes(body.status)) throw new BadRequestException('Невідомий статус замовлення.');
    const repo = this.db.repo(Order); const order = await repo.findOneBy({ id }); if (!order) throw new NotFoundException('Замовлення не знайдено.');
    const previousStatus = order.status;
    order.status = body.status;
    const saved = await repo.save(order);
    if (previousStatus !== saved.status) {
      const labels: Record<OrderStatus, string> = { NEW: 'нове', ACCEPTED: 'прийняте', PREPARING: 'готується', READY: 'готове', SERVED: 'видане', CANCELLED: 'скасоване' };
      void this.push.notifyGuest(saved.guestId, 'Оновлення замовлення', `Ваше замовлення ${labels[saved.status]}.`, '/?tab=orders');
    }
    return { id, status: saved.status, updatedAt: saved.updatedAt };
  }
  @Post('cafe-tables') async createTable(@Body() body: { label?: string; zone?: string }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    if (!body?.label?.trim() || !body.zone?.trim() || body.label.length > 50 || body.zone.length > 50) throw new BadRequestException('Вкажіть назву столу та зону.');
    const repo = this.db.repo(CafeTable); const table = await repo.save(repo.create({ label: body.label.trim(), zone: body.zone.trim(), qrToken: randomBytes(24).toString('base64url') }));
    const site = process.env.PUBLIC_SITE_URL ?? 'http://localhost:5173'; return { id: table.id, label: table.label, zone: table.zone, qrToken: table.qrToken, qrUrl: `${site}/?table=${encodeURIComponent(table.qrToken)}` };
  }
}

