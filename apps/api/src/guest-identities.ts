import { BadRequestException } from '@nestjs/common';
import { Guest } from './entities.js';

export type GuestIdentityRecord = Pick<Guest, 'id' | 'login' | 'displayName' | 'familyName'>;

export function normalizeGuestIdentity(value: string) {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('uk-UA');
}

export function guestFullName(guest: Pick<Guest, 'displayName' | 'familyName'>) {
  return [guest.displayName.trim(), guest.familyName?.trim()].filter(Boolean).join(' ');
}

export function resolveGuestIdentity(guests: GuestIdentityRecord[], identifier: string) {
  const key = normalizeGuestIdentity(identifier);
  const byLogin = guests.filter((guest) => normalizeGuestIdentity(guest.login) === key);
  if (byLogin.length === 1) return byLogin[0];
  const byName = guests.filter((guest) =>
    normalizeGuestIdentity(guestFullName(guest)) === key || normalizeGuestIdentity(guest.displayName) === key,
  );
  if (byName.length > 1) throw new BadRequestException('Знайдено кількох гостей з таким ім’ям. Введіть логін або ім’я та прізвище.');
  return byName[0] ?? null;
}
