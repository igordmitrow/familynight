import { BadRequestException, Body, ConflictException, Controller, Get, Headers, NotFoundException, Param, Patch, Post, Query, Req, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { GuestAuthService } from './guest-auth.service.js';
import { DatabaseService } from './database.service.js';
import { DiningTable, Guest, Reservation, ReservationStatus } from './entities.js';

function validWindow(startInput: string, endInput: string) {
  const startsAt = new Date(startInput); const endsAt = new Date(endInput); const duration = endsAt.getTime() - startsAt.getTime();
  if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime()) || duration < 1800000 || duration > 14400000 || startsAt <= new Date()) throw new BadRequestException('Оберіть час у майбутньому тривалістю від 30 хвилин до 4 годин.');
  return { startsAt, endsAt };
}
const ACTIVE = [ReservationStatus.PENDING, ReservationStatus.CONFIRMED];
function isReservationConflict(error: unknown) {
  const code = (error as { code?: string })?.code;
  return code === '40001' || code === '40P01' || code === '23P01';
}

@Controller('reservations')
export class ReservationsController {
  constructor(private readonly auth: GuestAuthService, private readonly db: DatabaseService) {}
  @Get('availability') async availability(@Req() request: Request, @Query('startsAt') startInput: string, @Query('endsAt') endInput: string, @Query('guests') guestsInput: string, @Query('reservationId') reservationId?: string) {
    const { startsAt, endsAt } = validWindow(startInput, endInput); const guests = Number(guestsInput);
    if (!Number.isInteger(guests) || guests < 1 || guests > 20) throw new BadRequestException('Кількість гостей має бути від 1 до 20.');
    if (reservationId) {
      const guestId = await this.auth.guestIdFromRequest(request);
      const ownReservation = await this.db.repo(Reservation).findOneBy({ id: reservationId, guestId });
      if (!ownReservation || !ACTIVE.includes(ownReservation.status)) throw new NotFoundException('Активне бронювання не знайдено.');
    }
    const bookedQuery = this.db.repo(Reservation).createQueryBuilder('r').select('DISTINCT r.tableId', 'tableId').where('r.status IN (:...active)', { active: ACTIVE }).andWhere('r.startsAt < :endsAt AND r.endsAt > :startsAt', { startsAt, endsAt });
    if (reservationId) bookedQuery.andWhere('r.id != :reservationId', { reservationId });
    const booked = await bookedQuery.getRawMany<{ tableId: string }>();
    const query = this.db.repo(DiningTable).createQueryBuilder('t').select(['t.id', 't.label', 't.capacity']).where('t.active = true').andWhere('t.capacity >= :guests', { guests }).orderBy('t.capacity', 'ASC');
    if (booked.length) query.andWhere('t.id NOT IN (:...ids)', { ids: booked.map((x) => x.tableId) });
    return query.getMany();
  }
  @Post() async create(@Req() request: Request, @Body() body: { tableId?: string; startsAt?: string; endsAt?: string; guests?: number; note?: string }) {
    const guestId = await this.auth.guestIdFromRequest(request);
    if (!body?.tableId || !body.startsAt || !body.endsAt || !Number.isInteger(body.guests) || body.guests! < 1 || body.guests! > 20 || (body.note?.length ?? 0) > 500) throw new BadRequestException('Перевірте стіл, час, кількість гостей і примітку.');
    const { startsAt, endsAt } = validWindow(body.startsAt, body.endsAt);
    try {
      return await this.db.dataSource.transaction('SERIALIZABLE', async (manager) => {
        const tables = manager.getRepository(DiningTable); const reservations = manager.getRepository(Reservation);
        const table = await tables.findOneBy({ id: body.tableId!, active: true });
        if (!table || table.capacity < body.guests!) throw new ConflictException('Цей стіл недоступний для вибраної кількості гостей.');
        const overlap = await reservations.createQueryBuilder('r').where('r.tableId = :tableId', { tableId: table.id }).andWhere('r.status IN (:...active)', { active: ACTIVE }).andWhere('r.startsAt < :endsAt AND r.endsAt > :startsAt', { startsAt, endsAt }).getOne();
        if (overlap) throw new ConflictException('Цей стіл щойно забронювали. Оновіть доступність.');
        const entity = reservations.create({ guestId, tableId: table.id, startsAt, endsAt, guests: body.guests!, note: body.note?.trim() || null });
        const saved = await reservations.save(entity);
        return { id: saved.id, startsAt: saved.startsAt, endsAt: saved.endsAt, guests: saved.guests, status: saved.status, table: { label: table.label } };
      });
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      if (isReservationConflict(error)) throw new ConflictException('Цей стіл щойно забронювали. Оновіть доступність.');
      throw error;
    }
  }
  @Get('mine') async mine(@Req() request: Request) {
    const guestId = await this.auth.guestIdFromRequest(request);
    return this.db.repo(Reservation).find({ where: { guestId }, order: { startsAt: 'ASC' }, relations: { table: true } });
  }

  @Patch(':id') async updateMine(@Req() request: Request, @Param('id') id: string, @Body() body: { tableId?: string; startsAt?: string; endsAt?: string; guests?: number; note?: string }) {
    const guestId = await this.auth.guestIdFromRequest(request);
    if (!body?.tableId || !body.startsAt || !body.endsAt || !Number.isInteger(body.guests) || body.guests! < 1 || body.guests! > 20 || (body.note?.length ?? 0) > 500) throw new BadRequestException('Перевірте стіл, час, кількість гостей і примітку.');
    const { startsAt, endsAt } = validWindow(body.startsAt, body.endsAt);
    try {
      return await this.db.dataSource.transaction('SERIALIZABLE', async (manager) => {
        const reservations = manager.getRepository(Reservation);
        const reservation = await reservations.findOneBy({ id, guestId });
        if (!reservation) throw new NotFoundException('Бронювання не знайдено.');
        if (!ACTIVE.includes(reservation.status) || reservation.startsAt <= new Date()) throw new ConflictException('Це бронювання вже не можна змінити.');
        const table = await manager.getRepository(DiningTable).findOneBy({ id: body.tableId!, active: true });
        if (!table || table.capacity < body.guests!) throw new ConflictException('Цей стіл недоступний для вибраної кількості гостей.');
        const overlap = await reservations.createQueryBuilder('r').where('r.tableId = :tableId', { tableId: table.id }).andWhere('r.id != :reservationId', { reservationId: id }).andWhere('r.status IN (:...active)', { active: ACTIVE }).andWhere('r.startsAt < :endsAt AND r.endsAt > :startsAt', { startsAt, endsAt }).getOne();
        if (overlap) throw new ConflictException('Цей стіл уже забронювали на вибраний час.');
        reservation.tableId = table.id;
        reservation.startsAt = startsAt;
        reservation.endsAt = endsAt;
        reservation.guests = body.guests!;
        reservation.note = body.note?.trim() || null;
        const saved = await reservations.save(reservation);
        return { id: saved.id, startsAt: saved.startsAt, endsAt: saved.endsAt, guests: saved.guests, note: saved.note, status: saved.status, table: { id: table.id, label: table.label, capacity: table.capacity } };
      });
    } catch (error) {
      if (error instanceof ConflictException || error instanceof NotFoundException) throw error;
      if (isReservationConflict(error)) throw new ConflictException('Цей стіл щойно забронювали. Оновіть доступність.');
      throw error;
    }
  }

  @Patch(':id/cancel') async cancelMine(@Req() request: Request, @Param('id') id: string) {
    const guestId = await this.auth.guestIdFromRequest(request);
    const repo = this.db.repo(Reservation);
    const reservation = await repo.findOneBy({ id, guestId });
    if (!reservation) throw new NotFoundException('Бронювання не знайдено.');
    if (!ACTIVE.includes(reservation.status) || reservation.startsAt <= new Date()) throw new ConflictException('Це бронювання вже не можна скасувати.');
    reservation.status = ReservationStatus.CANCELLED;
    await repo.save(reservation);
    return { id: reservation.id, status: reservation.status };
  }
}

@Controller('organizer/reservations')
export class ReservationAdminController {
  constructor(private readonly auth: GuestAuthService, private readonly db: DatabaseService) {}
  @Get() async list(@Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    return this.db.repo(Reservation).find({ where: ACTIVE.map((status) => ({ status })), order: { startsAt: 'ASC' }, relations: { table: true, guest: true } });
  }
  @Post('tables') async createTable(@Body() body: { label?: string; capacity?: number }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    if (!body?.label?.trim() || body.label.length > 50 || !Number.isInteger(body.capacity) || body.capacity! < 1 || body.capacity! > 30) throw new BadRequestException('Вкажіть назву столу й місткість від 1 до 30.');
    return this.db.repo(DiningTable).save(this.db.repo(DiningTable).create({ label: body.label.trim(), capacity: body.capacity! }));
  }
  @Patch(':id/status') async updateStatus(@Param('id') id: string, @Body() body: { status?: ReservationStatus }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    if (!body?.status || !Object.values(ReservationStatus).includes(body.status)) throw new BadRequestException('Невідомий статус бронювання.');
    const repo = this.db.repo(Reservation); const reservation = await repo.findOneBy({ id });
    if (!reservation) throw new BadRequestException('Бронювання не знайдено.');
    reservation.status = body.status;
    try {
      await repo.save(reservation);
    } catch (error) {
      if (isReservationConflict(error)) throw new ConflictException('Цей стіл уже заброньований на вибраний час.');
      throw error;
    }
    return { id, status: reservation.status };
  }
}
