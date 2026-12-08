import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Request, Response } from 'express';
import { IsNull } from 'typeorm';
import { DatabaseService } from './database.service.js';
import { Guest, GuestSession } from './entities.js';
import { assignmentForGuest } from './couples.js';

const COOKIE = 'fn_guest_session';
const SESSION_DAYS = 14;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class GuestAuthService {
  constructor(private readonly db: DatabaseService) {}
  private cookieOptions() { const secure = process.env.NODE_ENV === 'production'; return { httpOnly: true, secure, sameSite: secure ? 'none' as const : 'lax' as const, path: '/', maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000 }; }

  async login(code: string, response: Response) {
    const normalized = code.trim().toUpperCase();
    if (normalized.length < 6 || normalized.length > 48) throw new UnauthorizedException('Невірний або неактивний код.');
    const guest = await this.db.repo(Guest).findOneBy({ accessCodeHash: digest(normalized) });
    if (!guest || !guest.codeActive) throw new UnauthorizedException('Невірний або неактивний код.');
    const rawToken = randomBytes(32).toString('base64url');
    const session = this.db.repo(GuestSession).create({ tokenHash: digest(rawToken), guestId: guest.id, expiresAt: new Date(Date.now() + SESSION_DAYS * 86400000), revokedAt: null });
    await this.db.repo(GuestSession).save(session);
    response.cookie(COOKIE, rawToken, this.cookieOptions());
    return this.profile(guest.id);
  }

  async profile(guestId: string) {
    const guest = await this.db.repo(Guest).findOneBy({ id: guestId });
    if (!guest) throw new UnauthorizedException();
    const assignment = await assignmentForGuest(this.db, guest.id);
    return { id: guest.id, displayName: guest.displayName, assignment: assignment ? { id: assignment.id, riddleText: assignment.riddleText, targetKind: assignment.targetKind } : null };
  }

  async guestIdFromRequest(request: Request): Promise<string> {
    const token = this.readCookie(request, COOKIE);
    if (!token) throw new UnauthorizedException('Потрібен вхід за гостьовим кодом.');
    const session = await this.db.repo(GuestSession).findOne({ where: { tokenHash: digest(token) }, relations: { guest: true } });
    if (!session || session.revokedAt || session.expiresAt <= new Date() || !session.guest.codeActive) throw new UnauthorizedException('Сесія завершилась. Увійдіть за кодом ще раз.');
    return session.guestId;
  }

  async optionalGuestIdFromRequest(request: Request): Promise<string | null> {
    const token = this.readCookie(request, COOKIE);
    if (!token) return null;
    const session = await this.db.repo(GuestSession).findOne({ where: { tokenHash: digest(token) }, relations: { guest: true } });
    if (!session || session.revokedAt || session.expiresAt <= new Date() || !session.guest.codeActive) return null;
    return session.guestId;
  }

  async logout(request: Request, response: Response) {
    const token = this.readCookie(request, COOKIE);
    if (token) await this.db.repo(GuestSession).update({ tokenHash: digest(token), revokedAt: IsNull() }, { revokedAt: new Date() });
    const secure = process.env.NODE_ENV === 'production';
    response.clearCookie(COOKIE, { httpOnly: true, secure, sameSite: secure ? 'none' : 'lax', path: '/' });
    return { ok: true };
  }
  private readCookie(request: Request, name: string): string | null {
    const found = (request.headers.cookie ?? '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
    if (!found) return null;
    try { return decodeURIComponent(found.slice(name.length + 1)); } catch { return null; }
  }
  async rotateCode(guestId: string) {
    const rawCode = randomBytes(9).toString('base64url').toUpperCase();
    const result = await this.db.dataSource.transaction(async (manager) => {
      const guests = manager.getRepository(Guest); const sessions = manager.getRepository(GuestSession);
      const guest = await guests.findOneBy({ id: guestId });
      if (!guest) throw new UnauthorizedException('Гостя не знайдено.');
      guest.accessCodeHash = digest(rawCode); guest.codeVersion += 1; guest.codeActive = true;
      await guests.save(guest); await sessions.update({ guestId, revokedAt: IsNull() }, { revokedAt: new Date() });
      return guest;
    });
    return { guestId: result.id, codeVersion: result.codeVersion, code: rawCode };
  }
  async createGuest(displayName: string, familyName?: string) {
    const code = randomBytes(9).toString('base64url').toUpperCase();
    const guest = await this.db.repo(Guest).save(this.db.repo(Guest).create({ displayName: displayName.trim(), familyName: familyName?.trim() || null, accessCodeHash: digest(code) }));
    return { id: guest.id, displayName: guest.displayName, familyName: guest.familyName, codeVersion: guest.codeVersion, code };
  }
  async revokeCode(guestId: string) {
    await this.db.dataSource.transaction(async (manager) => {
      const guest = await manager.getRepository(Guest).findOneBy({ id: guestId });
      if (!guest) throw new UnauthorizedException('Гостя не знайдено.');
      guest.codeActive = false; guest.codeVersion += 1; await manager.getRepository(Guest).save(guest);
      await manager.getRepository(GuestSession).update({ guestId, revokedAt: IsNull() }, { revokedAt: new Date() });
    });
    return { ok: true };
  }
  async authorizeOrganizer(provided: string | undefined) {
    const expected = process.env.ORGANIZER_API_KEY;
    if (!expected || !provided) return false;
    const left = Buffer.from(provided); const right = Buffer.from(expected);
    return left.length === right.length && timingSafeEqual(left, right);
  }
}
