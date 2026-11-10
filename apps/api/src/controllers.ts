import { BadRequestException, Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { In } from 'typeorm';
import { GuestAuthService } from './guest-auth.service.js';
import { DatabaseService } from './database.service.js';
import { Guest, RiddleAssignment, TargetKind } from './entities.js';

@Controller()
export class HealthController {
  constructor(private readonly db: DatabaseService) {}
  @Get('health') async health() { await this.db.query('SELECT 1'); return { status: 'ok', service: 'family-night-api', database: 'connected' }; }
}

@Controller('auth')
export class GuestAuthController {
  constructor(private readonly auth: GuestAuthService) {}
  @Post('guest/code') @HttpCode(HttpStatus.OK) @Throttle({ default: { limit: 300, ttl: 60_000 } })
  login(@Body() body: { code?: string }, @Res({ passthrough: true }) response: Response) {
    if (typeof body?.code !== 'string') throw new UnauthorizedException('Введіть код із запрошення.');
    return this.auth.login(body.code, response);
  }
  @Get('guest/me') async me(@Req() request: Request) { return this.auth.profile(await this.auth.guestIdFromRequest(request)); }
  @Post('guest/logout') @HttpCode(HttpStatus.OK) logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) { return this.auth.logout(request, response); }
}

@Controller('organizer/guests')
export class GuestCodeAdminController {
  constructor(private readonly auth: GuestAuthService, private readonly db: DatabaseService) {}
  @Get() async list(@Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    const guests = await this.db.repo(Guest).find({ select: { id: true, displayName: true, familyName: true, codeVersion: true, codeActive: true, createdAt: true }, relations: { assignment: true }, order: { displayName: 'ASC' } });
    return guests.map(({ assignment, ...guest }) => ({ ...guest, assignment: assignment ? { id: assignment.id, active: assignment.active, targetKind: assignment.targetKind } : null }));
  }
  @Post() async create(@Body() body: { displayName?: string; familyName?: string }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    if (!body?.displayName?.trim() || body.displayName.trim().length > 100) throw new BadRequestException('Вкажіть ім’я гостя (до 100 символів).');
    return this.auth.createGuest(body.displayName, body.familyName);
  }
  @Post(':id/rotate-code') async rotate(@Param('id') id: string, @Headers('x-organizer-key') key?: string) { if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException(); return this.auth.rotateCode(id); }
  @Post(':id/revoke-code') async revoke(@Param('id') id: string, @Headers('x-organizer-key') key?: string) { if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException(); return this.auth.revokeCode(id); }
  @Post(':id/assignment') async setAssignment(@Param('id') id: string, @Body() body: { riddleText?: string; targetKind?: 'PERSON' | 'COUPLE'; targetGuestIds?: string[] }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    if (!body?.riddleText?.trim() || body.riddleText.length > 1000 || !['PERSON', 'COUPLE'].includes(body.targetKind ?? '') || !Array.isArray(body.targetGuestIds) || body.targetGuestIds.some((guestId) => typeof guestId !== 'string')) throw new BadRequestException('Перевірте текст загадки, тип цілі та список гостей.');
    const required = body.targetKind === 'COUPLE' ? 2 : 1;
    if (body.targetGuestIds.length !== required || new Set(body.targetGuestIds).size !== required) throw new BadRequestException(body.targetKind === 'COUPLE' ? 'Для пари вкажіть рівно двох гостей.' : 'Для однієї особи вкажіть рівно одного гостя.');
    const guestRepo = this.db.repo(Guest);
    if ((await guestRepo.countBy({ id: In(body.targetGuestIds) })) !== required) throw new BadRequestException('Один чи кілька гостей не знайдені.');
    if (!(await guestRepo.exists({ where: { id } }))) throw new BadRequestException('Гостя не знайдено.');
    if (body.targetGuestIds.includes(id)) throw new BadRequestException('Гість має шукати іншого гостя, а не себе.');
    const repo = this.db.repo(RiddleAssignment);
    await repo.upsert({ guestId: id, riddleText: body.riddleText.trim(), targetKind: body.targetKind as TargetKind, targetGuestIds: body.targetGuestIds, active: true }, ['guestId']);
    const result = await repo.findOneByOrFail({ guestId: id });
    return { id: result.id, guestId: result.guestId, riddleText: result.riddleText, targetKind: result.targetKind, targetGuestIds: result.targetGuestIds, active: result.active };
  }
}
