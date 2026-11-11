import { BadRequestException, Body, Controller, Get, Headers, NotFoundException, Param, Patch, Post, Req, UnauthorizedException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { In, Not } from 'typeorm';
import { Request } from 'express';
import { GuestAuthService } from './guest-auth.service.js';
import { DatabaseService } from './database.service.js';
import { CafeTable, MenuItem, Order, OrderItem, OrderSource, OrderStatus } from './entities.js';
import { PushService } from './push.controller.js';

type RequestedItem = { menuItemId: string; quantity: number };
function validateOrder(items: RequestedItem[]) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 30) throw new BadRequestException('Додайте від 1 до 30 позицій.');
  if (items.some((item) => !item || typeof item.menuItemId !== 'string' || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20)) throw new BadRequestException('Перевірте склад і кількість позицій.');
  if (new Set(items.map((item) => item.menuItemId)).size !== items.length) throw new BadRequestException('Об’єднайте однакові позиції в один рядок.');
}
async function buildOrder(db: DatabaseService, data: Partial<Order>, requested: RequestedItem[], fields?: string[]) {
  return db.dataSource.transaction(async (manager) => {
    const menuRepo = manager.getRepository(MenuItem); const orderRepo = manager.getRepository(Order); const itemRepo = manager.getRepository(OrderItem);
    const ids = requested.map((x) => x.menuItemId); const menu = await menuRepo.createQueryBuilder('m').where('m.id IN (:...ids)', { ids }).andWhere('m.available = true').getMany();
    if (menu.length !== requested.length) throw new BadRequestException('Одна з позицій більше недоступна. Оновіть меню.');
    const byId = new Map(menu.map((x) => [x.id, x]));
    const order = await orderRepo.save(orderRepo.create(data));
    const items = requested.map((x) => { const m = byId.get(x.menuItemId)!; return itemRepo.create({ orderId: order.id, menuItemId: m.id, itemName: m.name, unitPriceCents: m.priceCents, quantity: x.quantity }); });
    await itemRepo.save(items);
    return { order, items };
  });
}

@Controller('menu')
export class PublicMenuController {
  constructor(private readonly db: DatabaseService) {}
  @Get() list() { return this.db.repo(MenuItem).find({ where: { available: true }, order: { sortOrder: 'ASC', name: 'ASC' }, select: { id: true, name: true, description: true, category: true, allergens: true } }); }
}

@Controller('orders')
export class QROrdersController {
  constructor(private readonly db: DatabaseService, private readonly auth: GuestAuthService) {}
  @Get('mine') async mine(@Req() request: Request) {
    const guestId = await this.auth.guestIdFromRequest(request);
    return this.db.repo(Order).find({ where: { guestId }, order: { createdAt: 'DESC' }, relations: { items: true } });
  }
  @Get('table/:token') async table(@Param('token') token: string) {
    const table = await this.db.repo(CafeTable).findOne({ where: { qrToken: token, active: true }, select: { label: true, zone: true } });
    if (!table) throw new BadRequestException('QR-код не активний. Зверніться до персоналу.'); return table;
  }
  @Post('qr') async create(@Req() request: Request, @Body() body: { tableToken?: string; guestName?: string; note?: string; items?: RequestedItem[] }) {
    if (!body?.tableToken || !body.guestName?.trim() || body.guestName.trim().length > 100 || (body.note?.length ?? 0) > 500) throw new BadRequestException('Вкажіть стіл, ім’я та коректні примітки.');
    validateOrder(body.items ?? []);
    const table = await this.db.repo(CafeTable).findOneBy({ qrToken: body.tableToken, active: true });
    if (!table) throw new BadRequestException('Цей QR-код столу більше не активний.');
    const guestId = await this.auth.optionalGuestIdFromRequest(request);
    const { order, items } = await buildOrder(this.db, { guestId, guestName: body.guestName.trim(), tableId: table.id, tableLabel: table.label, source: OrderSource.QR, note: body.note?.trim() || null }, body.items!);
    return { id: order.id, tableLabel: order.tableLabel, status: order.status, createdAt: order.createdAt, items: items.map(({ itemName, unitPriceCents, quantity }) => ({ itemName, unitPriceCents, quantity })), message: 'Замовлення передано персоналу. Оплату приймають на місці.' };
  }
}

@Controller('organizer')
export class CafeOperationsController {
  constructor(private readonly auth: GuestAuthService, private readonly db: DatabaseService, private readonly push: PushService) {}
  @Get('orders') async orders(@Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    return this.db.repo(Order).find({ where: { status: Not(In([OrderStatus.SERVED, OrderStatus.CANCELLED])) }, order: { createdAt: 'ASC' }, relations: { items: true } });
  }
  @Post('menu') async createMenuItem(@Body() body: { name?: string; description?: string; category?: string; priceCents?: number }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    if (!body?.name?.trim() || !body.category?.trim() || body.name.length > 100 || body.category.length > 100 || !Number.isInteger(body.priceCents) || body.priceCents! < 0 || (body.description?.length ?? 0) > 500) throw new BadRequestException('Перевірте назву, категорію, ціну в копійках і опис.');
    const repo = this.db.repo(MenuItem); return repo.save(repo.create({ name: body.name.trim(), category: body.category.trim(), description: body.description?.trim() || null, priceCents: body.priceCents! }));
  }
  @Patch('menu/:id') async editMenuItem(@Param('id') id: string, @Body() body: { name?: string; description?: string; category?: string; priceCents?: number; available?: boolean }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    const data: Partial<MenuItem> = {};
    if (body?.name !== undefined) { if (!body.name.trim() || body.name.length > 100) throw new BadRequestException('Перевірте назву.'); data.name = body.name.trim(); }
    if (body?.category !== undefined) { if (!body.category.trim() || body.category.length > 100) throw new BadRequestException('Перевірте категорію.'); data.category = body.category.trim(); }
    if (body?.description !== undefined) { if (body.description.length > 500) throw new BadRequestException('Опис задовгий.'); data.description = body.description.trim() || null; }
    if (body?.priceCents !== undefined) { if (!Number.isInteger(body.priceCents) || body.priceCents < 0) throw new BadRequestException('Ціна має бути цілим числом у копійках.'); data.priceCents = body.priceCents; }
    if (body?.available !== undefined) data.available = body.available;
    const repo = this.db.repo(MenuItem); const item = await repo.findOneBy({ id }); if (!item) throw new NotFoundException('Позицію меню не знайдено.');
    Object.assign(item, data); return repo.save(item);
  }
  @Post('orders/waiter') async waiterOrder(@Body() body: { guestName?: string; tableLabel?: string; note?: string; items?: RequestedItem[] }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    if (!body?.guestName?.trim() || !body.tableLabel?.trim() || body.guestName.length > 100 || body.tableLabel.length > 50 || (body.note?.length ?? 0) > 500) throw new BadRequestException('Вкажіть ім’я гостя, стіл і коректні примітки.');
    validateOrder(body.items ?? []);
    const { order, items } = await buildOrder(this.db, { guestName: body.guestName.trim(), tableLabel: body.tableLabel.trim(), source: OrderSource.WAITER, note: body.note?.trim() || null }, body.items!);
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

