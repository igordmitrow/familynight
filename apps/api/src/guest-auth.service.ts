import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Request, Response } from 'express';
import { IsNull } from 'typeorm';
import { DatabaseService } from './database.service.js';
import { Guest, GuestSession } from './entities.js';
import { assignmentForGuest } from './couples.js';
import { isRiddleReleased, RIDDLE_UNLOCK_AT } from './riddle-release.js';

const COOKIE = 'fn_guest_session';
const SESSION_DAYS = 14;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class GuestAuthService {
  constructor(private readonly db: DatabaseService) {}
  private cookieOptions() { const secure = process.env.NODE_ENV === 'production'; return { httpOnly: true, secure, sameSite: secure ? 'none' as const : 'lax' as const, path: '/', maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000 }; }

  async login(login: string, response: Response) {
    const normalized = login.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(normalized)) throw new UnauthorizedException('Перевірте логін.');
    const guest = await this.db.repo(Guest).findOneBy({ login: normalized, codeActive: true });
    if (!guest) throw new UnauthorizedException('Користувача з таким логіном не знайдено або його вимкнено.');
    const rawToken = randomBytes(32).toString('base64url');
    const session = this.db.repo(GuestSession).create({ tokenHash: digest(rawToken), guestId: guest.id, expiresAt: new Date(Date.now() + SESSION_DAYS * 86400000), revokedAt: null });
    await this.db.repo(GuestSession).save(session);
    response.cookie(COOKIE, rawToken, this.cookieOptions());
    return this.profile(guest.id);
  }

  async profile(guestId: string) {
    const guest = await this.db.repo(Guest).findOneBy({ id: guestId });
    if (!guest) throw new UnauthorizedException();
    const riddleUnlocked = isRiddleReleased();
    const assignment = riddleUnlocked ? await assignmentForGuest(this.db, guest.id) : null;
    return { id: guest.id, login: guest.login, firstName: guest.displayName, familyName: guest.familyName, displayName: guest.displayName, riddleUnlocked, riddleUnlockAt: RIDDLE_UNLOCK_AT.toISOString(), assignment: assignment ? { id: assignment.id, riddleText: assignment.riddleText, targetKind: assignment.targetKind } : null };
  }

  async guestIdFromRequest(request: Request): Promise<string> {
    const token = this.readCookie(request, COOKIE);
    if (!token) throw new UnauthorizedException('Потрібен вхід за логіном.');
    const session = await this.db.repo(GuestSession).findOne({ where: { tokenHash: digest(token) }, relations: { guest: true } });
    if (!session || session.revokedAt || session.expiresAt <= new Date() || !session.guest.codeActive) throw new UnauthorizedException('Сесія завершилась. Увійдіть за логіном ще раз.');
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
  async createGuest(login: string, firstName: string, familyName: string) {
    const normalizedLogin = login.trim().toLowerCase();
    const repo = this.db.repo(Guest);
    if (await repo.exists({ where: { login: normalizedLogin } })) throw new ConflictException('Такий логін уже використовується.');
    try {
      const guest = await repo.save(repo.create({ login: normalizedLogin, displayName: firstName.trim(), familyName: familyName.trim(), accessCodeHash: null, codeActive: true }));
      return { id: guest.id, login: guest.login, firstName: guest.displayName, familyName: guest.familyName, active: guest.codeActive };
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === '23505') throw new ConflictException('Такий логін уже використовується.');
      throw error;
    }
  }
  async authorizeOrganizer(provided: string | undefined) {
    const expected = process.env.ORGANIZER_API_KEY;
    if (!expected || !provided) return false;
    const left = Buffer.from(provided); const right = Buffer.from(expected);
    return left.length === right.length && timingSafeEqual(left, right);
  }
}
