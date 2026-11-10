import { BadRequestException, Body, Controller, Get, Headers, NotFoundException, Param, Patch, Post, UnauthorizedException } from '@nestjs/common';
import { GuestAuthService } from './guest-auth.service.js';
import { DatabaseService } from './database.service.js';
import { CafeHours, ScheduleItem, VenueMap } from './entities.js';

@Controller('schedule')
export class PublicScheduleController {
  constructor(private readonly db: DatabaseService) {}
  @Get() async get() {
    const [items, cafeHours, venueMap] = await Promise.all([
      this.db.repo(ScheduleItem).find({ order: { sortOrder: 'ASC', startsAt: 'ASC' } }),
      this.db.repo(CafeHours).findOneBy({ id: 'main' }),
      this.db.repo(VenueMap).findOneBy({ id: 'main' }),
    ]);
    return { items, cafeHours, venueMap };
  }
}

@Controller('organizer/schedule')
export class ScheduleAdminController {
  constructor(private readonly auth: GuestAuthService, private readonly db: DatabaseService) {}
  @Post('items') async add(@Body() body: { title?: string; description?: string; startsAt?: string; endsAt?: string; location?: string; sortOrder?: number }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    const startsAt = new Date(body?.startsAt ?? ''); const endsAt = body?.endsAt ? new Date(body.endsAt) : null;
    if (!body?.title?.trim() || body.title.length > 120 || !Number.isFinite(startsAt.getTime()) || (endsAt && (!Number.isFinite(endsAt.getTime()) || endsAt <= startsAt)) || (body.description?.length ?? 0) > 500 || (body.location?.length ?? 0) > 120) throw new BadRequestException('Перевірте назву, опис і час події.');
    const repo = this.db.repo(ScheduleItem); return repo.save(repo.create({ title: body.title.trim(), description: body.description?.trim() || null, startsAt, endsAt, location: body.location?.trim() || null, sortOrder: Number.isInteger(body.sortOrder) ? body.sortOrder! : 0 }));
  }
  @Patch('items/:id') async edit(@Param('id') id: string, @Body() body: { title?: string; description?: string; startsAt?: string; endsAt?: string; location?: string; sortOrder?: number }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    const data: Partial<ScheduleItem> = {};
    if (body?.title !== undefined) { if (!body.title.trim() || body.title.length > 120) throw new BadRequestException('Перевірте назву.'); data.title = body.title.trim(); }
    if (body?.description !== undefined) { if (body.description.length > 500) throw new BadRequestException('Опис задовгий.'); data.description = body.description.trim() || null; }
    if (body?.startsAt !== undefined) { const value = new Date(body.startsAt); if (!Number.isFinite(value.getTime())) throw new BadRequestException('Некоректний час.'); data.startsAt = value; }
    if (body?.endsAt !== undefined) { const value = body.endsAt ? new Date(body.endsAt) : null; if (value && !Number.isFinite(value.getTime())) throw new BadRequestException('Некоректний час завершення.'); data.endsAt = value; }
    if (body?.location !== undefined) data.location = body.location.trim() || null;
    if (body?.sortOrder !== undefined) { if (!Number.isInteger(body.sortOrder)) throw new BadRequestException('Порядок має бути цілим числом.'); data.sortOrder = body.sortOrder; }
    const repo = this.db.repo(ScheduleItem); const item = await repo.findOneBy({ id }); if (!item) throw new NotFoundException('Подію не знайдено.'); Object.assign(item, data); return repo.save(item);
  }
  @Patch('cafe-hours') async hours(@Body() body: { openAt?: string; closeAt?: string; label?: string }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    const time = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!body?.openAt || !body.closeAt || !time.test(body.openAt) || !time.test(body.closeAt) || (body.label?.length ?? 0) > 100) throw new BadRequestException('Вкажіть години у форматі HH:mm.');
    const repo = this.db.repo(CafeHours); const entity = await repo.findOneBy({ id: 'main' }) ?? repo.create({ id: 'main' }); entity.openAt = body.openAt; entity.closeAt = body.closeAt; entity.label = body.label?.trim() || 'Години роботи кав’ярні'; return repo.save(entity);
  }
  @Patch('venue-map') async map(@Body() body: { title?: string; imageUrl?: string; description?: string }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    if (!body?.title?.trim() || body.title.length > 120 || (body.imageUrl && !/^https:\/\//.test(body.imageUrl)) || (body.description?.length ?? 0) > 500) throw new BadRequestException('Перевірте назву, HTTPS-посилання та опис мапи.');
    const repo = this.db.repo(VenueMap); const entity = await repo.findOneBy({ id: 'main' }) ?? repo.create({ id: 'main' }); entity.title = body.title.trim(); entity.imageUrl = body.imageUrl || null; entity.description = body.description?.trim() || null; return repo.save(entity);
  }
}
