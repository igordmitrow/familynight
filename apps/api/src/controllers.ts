import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Headers, HttpCode, HttpStatus, Param, Patch, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { In, IsNull } from 'typeorm';
import { GuestAuthService } from './guest-auth.service.js';
import { DatabaseService } from './database.service.js';
import { Guest, GuestCouple, GuestCoupleMember, GuestSession, PhotoSubmission, RiddleAssignment, TargetKind } from './entities.js';
import { guestCouples } from './couples.js';

@Controller()
export class HealthController {
  constructor(private readonly db: DatabaseService) {}
  @Get('health') async health() { await this.db.query('SELECT 1'); return { status: 'ok', service: 'family-night-api', database: 'connected' }; }
}

@Controller('auth')
export class GuestAuthController {
  constructor(private readonly auth: GuestAuthService) {}
  @Post('guest/login') @HttpCode(HttpStatus.OK) @Throttle({ default: { limit: 300, ttl: 60_000 } })
  login(@Body() body: { login?: string }, @Res({ passthrough: true }) response: Response) {
    if (typeof body?.login !== 'string') throw new UnauthorizedException('Введіть логін.');
    return this.auth.login(body.login, response);
  }
  @Get('guest/me') async me(@Req() request: Request) { return this.auth.profile(await this.auth.guestIdFromRequest(request)); }
  @Post('guest/logout') @HttpCode(HttpStatus.OK) logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) { return this.auth.logout(request, response); }
}

@Controller('organizer/guests')
export class GuestCodeAdminController {
  constructor(private readonly auth: GuestAuthService, private readonly db: DatabaseService) {}
  @Get() async list(@Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    const guests = await this.db.repo(Guest).find({ select: { id: true, login: true, displayName: true, familyName: true, codeActive: true, createdAt: true }, relations: { assignment: true }, order: { displayName: 'ASC', familyName: 'ASC' } });
    const guestsById = new Map(guests.map((guest) => [guest.id, guest]));
    const couples = await guestCouples(this.db);
    const coupleByGuest = new Map<string, (typeof couples)[number]>();
    for (const couple of couples) {
      coupleByGuest.set(couple.firstGuestId, couple);
      coupleByGuest.set(couple.secondGuestId, couple);
    }
    return guests.map(({ assignment, ...guest }) => {
      const couple = coupleByGuest.get(guest.id);
      const partnerId = couple ? couple.firstGuestId === guest.id ? couple.secondGuestId : couple.firstGuestId : null;
      return { ...guest, firstName: guest.displayName, active: guest.codeActive, couple: couple && partnerId ? { id: couple.coupleId, partnerGuestId: partnerId, partnerDisplayName: guestsById.get(partnerId)?.displayName ?? null } : null, assignment: assignment ? { id: assignment.id, active: assignment.active, targetKind: assignment.targetKind, targetCoupleId: assignment.targetCoupleId } : null };
    });
  }
  @Post() async create(@Body() body: { login?: string; firstName?: string; familyName?: string }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    const login = body?.login?.trim().toLowerCase();
    const firstName = body?.firstName?.trim();
    const familyName = body?.familyName?.trim();
    if (!login || !/^[a-z0-9._-]{3,40}$/.test(login) || !firstName || firstName.length > 100 || !familyName || familyName.length > 100) throw new BadRequestException('Вкажіть логін (3–40 латинських літер, цифр, крапок, дефісів або підкреслень), ім’я та прізвище.');
    return this.auth.createGuest(login, firstName, familyName);
  }
  @Patch(':id') async edit(@Param('id') id: string, @Body() body: { login?: string; firstName?: string; familyName?: string; active?: boolean }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    const repo = this.db.repo(Guest);
    const guest = await repo.findOneBy({ id });
    if (!guest) throw new BadRequestException('Користувача не знайдено.');
    if (body?.login !== undefined) {
      const login = body.login.trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,40}$/.test(login)) throw new BadRequestException('Перевірте логін.');
      const duplicate = await repo.findOneBy({ login });
      if (duplicate && duplicate.id !== id) throw new ConflictException('Такий логін уже використовується.');
      guest.login = login;
    }
    if (body?.firstName !== undefined) { if (!body.firstName.trim() || body.firstName.trim().length > 100) throw new BadRequestException('Перевірте ім’я.'); guest.displayName = body.firstName.trim(); }
    if (body?.familyName !== undefined) { if (!body.familyName.trim() || body.familyName.trim().length > 100) throw new BadRequestException('Перевірте прізвище.'); guest.familyName = body.familyName.trim(); }
    if (body?.active !== undefined) {
      guest.codeActive = body.active;
      if (!body.active) await this.db.repo(GuestSession).update({ guestId: id, revokedAt: IsNull() }, { revokedAt: new Date() });
    }
    await repo.save(guest);
    return { id: guest.id, login: guest.login, firstName: guest.displayName, familyName: guest.familyName, active: guest.codeActive };
  }
  @Post(':id/couple') async linkCouple(@Param('id') id: string, @Body() body: { partnerGuestId?: string }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    const partnerId = body?.partnerGuestId;
    if (!partnerId || partnerId === id) throw new BadRequestException('Вкажіть іншого гостя як партнера.');
    const guestRepo = this.db.repo(Guest);
    if ((await guestRepo.countBy({ id: In([id, partnerId]) })) !== 2) throw new BadRequestException('Одного чи кількох гостей не знайдено.');
    const members = this.db.repo(GuestCoupleMember);
    const existing = await members.find({ where: [{ guestId: id }, { guestId: partnerId }] });
    if (existing.length) {
      if (existing.length === 2 && existing[0].coupleId === existing[1].coupleId) return { coupleId: existing[0].coupleId, guestIds: [id, partnerId] };
      throw new ConflictException('Один із гостей уже входить до іншої пари. Спершу роз’єднайте її.');
    }
    return this.db.dataSource.transaction(async (manager) => {
      const couple = await manager.getRepository(GuestCouple).save(manager.getRepository(GuestCouple).create({}));
      await manager.getRepository(GuestCoupleMember).save([
        manager.getRepository(GuestCoupleMember).create({ coupleId: couple.id, guestId: id }),
        manager.getRepository(GuestCoupleMember).create({ coupleId: couple.id, guestId: partnerId }),
      ]);
      const assignmentRepo = manager.getRepository(RiddleAssignment);
      const assignments = await assignmentRepo.find({ where: [{ guestId: id }, { guestId: partnerId }], order: { active: 'DESC', updatedAt: 'DESC', id: 'ASC' } });
      if (assignments.length) {
        const shared = assignments[0];
        for (const duplicate of assignments.slice(1)) {
          await manager.getRepository(PhotoSubmission).update({ assignmentId: duplicate.id }, { assignmentId: shared.id });
          await assignmentRepo.delete({ id: duplicate.id });
        }
        shared.ownerCoupleId = couple.id;
        await assignmentRepo.save(shared);
      }
      return { coupleId: couple.id, guestIds: [id, partnerId] };
    });
  }
  @Delete(':id/couple') async unlinkCouple(@Param('id') id: string, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    const member = await this.db.repo(GuestCoupleMember).findOneBy({ guestId: id });
    if (!member) return { ok: true };
    if (await this.db.repo(RiddleAssignment).countBy({ targetCoupleId: member.coupleId })) throw new ConflictException('Спершу змініть або видаліть загадки, що використовують цю пару.');
    await this.db.repo(RiddleAssignment).update({ ownerCoupleId: member.coupleId }, { ownerCoupleId: null });
    await this.db.repo(GuestCouple).delete({ id: member.coupleId });
    return { ok: true };
  }
  @Post(':id/assignment') async setAssignment(@Param('id') id: string, @Body() body: { riddleText?: string; targetKind?: 'PERSON' | 'COUPLE' | 'SIBLINGS'; targetGuestIds?: string[]; targetCoupleId?: string }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    if (!body?.riddleText?.trim() || body.riddleText.length > 1000 || !['PERSON', 'COUPLE', 'SIBLINGS'].includes(body.targetKind ?? '')) throw new BadRequestException('Перевірте текст загадки та тип цілі.');
    const pairTarget = body.targetKind === 'COUPLE' || body.targetKind === 'SIBLINGS';
    const required = pairTarget ? 2 : 1;
    let targetGuestIds: string[];
    let targetCoupleId: string | null = null;
    if (pairTarget) {
      if (!body.targetCoupleId) throw new BadRequestException('Виберіть створену пару як ціль загадки.');
      const members = await this.db.repo(GuestCoupleMember).findBy({ coupleId: body.targetCoupleId });
      if (members.length !== 2) throw new BadRequestException('Пару не знайдено або вона налаштована некоректно.');
      targetGuestIds = members.map((member) => member.guestId);
      targetCoupleId = body.targetCoupleId;
    } else {
      if (!Array.isArray(body.targetGuestIds) || body.targetGuestIds.length !== 1 || typeof body.targetGuestIds[0] !== 'string') throw new BadRequestException('Для однієї особи вкажіть рівно одного гостя.');
      targetGuestIds = body.targetGuestIds;
    }
    if (targetGuestIds.length !== required || new Set(targetGuestIds).size !== required) throw new BadRequestException('Некоректна ціль загадки.');
    const guestRepo = this.db.repo(Guest);
    if ((await guestRepo.countBy({ id: In(targetGuestIds) })) !== required) throw new BadRequestException('Один чи кілька гостей не знайдені.');
    if (!(await guestRepo.exists({ where: { id } }))) throw new BadRequestException('Гостя не знайдено.');
    if (targetGuestIds.includes(id)) throw new BadRequestException('Гість має шукати іншого гостя, а не себе.');
    const repo = this.db.repo(RiddleAssignment);
    const membership = await this.db.repo(GuestCoupleMember).findOneBy({ guestId: id });
    let result: RiddleAssignment;
    if (membership) {
      const shared = await repo.findOneBy({ ownerCoupleId: membership.coupleId });
      if (shared) {
        Object.assign(shared, { riddleText: body.riddleText.trim(), targetKind: body.targetKind as TargetKind, targetGuestIds, targetCoupleId, active: true });
        result = await repo.save(shared);
      } else {
        result = await repo.save(repo.create({ guestId: id, ownerCoupleId: membership.coupleId, riddleText: body.riddleText.trim(), targetKind: body.targetKind as TargetKind, targetGuestIds, targetCoupleId, active: true }));
      }
    } else {
      await repo.upsert({ guestId: id, ownerCoupleId: null, riddleText: body.riddleText.trim(), targetKind: body.targetKind as TargetKind, targetGuestIds, targetCoupleId, active: true }, ['guestId']);
      result = await repo.findOneByOrFail({ guestId: id });
    }
    return { id: result.id, guestId: result.guestId, riddleText: result.riddleText, targetKind: result.targetKind, targetGuestIds: result.targetGuestIds, targetCoupleId: result.targetCoupleId, active: result.active };
  }
}
