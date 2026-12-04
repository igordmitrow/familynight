import { BadRequestException } from '@nestjs/common';
import { DatabaseService } from './database.service.js';
import { GuestCoupleMember, RiddleAssignment } from './entities.js';
import { IsNull } from 'typeorm';

export type GuestCouple = { coupleId: string; firstGuestId: string; secondGuestId: string };

export async function guestCouples(db: DatabaseService): Promise<GuestCouple[]> {
  const members = await db.repo(GuestCoupleMember).find({ order: { coupleId: 'ASC', guestId: 'ASC' } });
  const groups = new Map<string, string[]>();
  for (const member of members) groups.set(member.coupleId, [...(groups.get(member.coupleId) ?? []), member.guestId]);
  const couples: GuestCouple[] = [];
  for (const [coupleId, guestIds] of groups) {
    if (guestIds.length !== 2 || guestIds[0] === guestIds[1]) {
      throw new BadRequestException('У профілі пари має бути рівно двоє різних гостей.');
    }
    couples.push({ coupleId, firstGuestId: guestIds[0], secondGuestId: guestIds[1] });
  }
  return couples;
}

export async function guestCoupleMap(db: DatabaseService): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const pair of await guestCouples(db)) {
    map.set(pair.firstGuestId, pair.secondGuestId);
    map.set(pair.secondGuestId, pair.firstGuestId);
  }
  return map;
}

export async function assignmentForGuest(db: DatabaseService, guestId: string): Promise<RiddleAssignment | null> {
  const member = await db.repo(GuestCoupleMember).findOneBy({ guestId });
  if (member) {
    const shared = await db.repo(RiddleAssignment).findOneBy({ ownerCoupleId: member.coupleId, active: true });
    if (shared) return shared;
  }
  return db.repo(RiddleAssignment).findOneBy({ guestId, ownerCoupleId: IsNull(), active: true });
}
