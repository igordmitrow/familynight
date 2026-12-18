import { createHash } from 'node:crypto';
import { MigrationInterface, QueryRunner } from 'typeorm';

const id = (value: string) => createHash('md5').update(`family-night-riddles:${value}`).digest('hex');
const normalized = (login: string) => login.toLowerCase();
const pairId = (first: string, second: string) =>
  id(`couple:${[normalized(first), normalized(second)].sort().join(':')}`);

const assignments = [
  {
    ownerLogins: ['vpoliatsko'],
    riddleText: 'Львівська кава й одеський морський бриз — несподіване поєднання, фундамент якого заклали на будові.',
    targetLogins: ['bbalyk', 'obalyk'],
  },
  {
    ownerLogins: ['bbalyk', 'obalyk'],
    riddleText: 'Представниця молодого покоління з витонченим смаком і дизайнерським поглядом на світ.',
    targetLogins: ['VPOLIATSKO'],
  },
  {
    ownerLogins: ['vzehria'],
    riddleText: 'Поки вони допомагали творити юридичну історію Бетелю, поруч із ними підростало його майбутнє.',
    targetLogins: ['vkarpov', 'akarpova'],
  },
  {
    ownerLogins: ['vkarpov', 'akarpova'],
    riddleText: 'Румун за походженням, будівельник за покликанням, холостяк за сімейним станом. Його рецепт успішної будови починається не з бетону, а з піци.',
    targetLogins: ['vzehria'],
  },
];

export class AddFamilyRiddles1000000000021 implements MigrationInterface {
  name = 'AddFamilyRiddles1000000000021';

  async up(queryRunner: QueryRunner): Promise<void> {
    const guestIds = new Map<string, string>();
    for (const login of [...new Set(assignments.flatMap(({ ownerLogins, targetLogins }) => [...ownerLogins, ...targetLogins]))]) {
      const key = normalized(login);
      const rows = await queryRunner.query(`SELECT "id" FROM "Guest" WHERE lower("login") = $1`, [key]) as { id: string }[];
      if (!rows[0]) throw new Error(`Cannot add family riddles: guest ${login} does not exist`);
      guestIds.set(key, rows[0].id);
    }

    const couples = [...new Set(assignments.flatMap(({ ownerLogins, targetLogins }) => [ownerLogins, targetLogins]).filter((logins) => logins.length === 2))];
    for (const logins of couples) {
      const couple = pairId(logins[0], logins[1]);
      await queryRunner.query(`INSERT INTO "GuestCouple" ("id") VALUES ($1) ON CONFLICT ("id") DO NOTHING`, [couple]);
      for (const login of logins) {
        await queryRunner.query(
          `INSERT INTO "GuestCoupleMember" ("id", "coupleId", "guestId") VALUES ($1, $2, $3) ON CONFLICT ("guestId") DO NOTHING`,
          [id(`member:${couple}:${normalized(login)}`), couple, guestIds.get(normalized(login))],
        );
      }
    }

    for (const { ownerLogins, riddleText, targetLogins } of assignments) {
      const ownerCoupleId = ownerLogins.length === 2 ? pairId(ownerLogins[0], ownerLogins[1]) : null;
      const targetCoupleId = targetLogins.length === 2 ? pairId(targetLogins[0], targetLogins[1]) : null;
      const targetKind = targetCoupleId ? 'COUPLE' : 'PERSON';
      const ownerIds = ownerLogins.map((login) => guestIds.get(normalized(login))!);
      const targetIds = targetLogins.map((login) => guestIds.get(normalized(login))!);
      const assignmentId = id(`assignment:${[...ownerLogins].map(normalized).sort().join(':')}`);

      if (ownerCoupleId) {
        await queryRunner.query(
          `INSERT INTO "RiddleAssignment" ("id", "guestId", "ownerCoupleId", "riddleText", "targetKind", "targetGuestIds", "targetCoupleId", "active")
           VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
           ON CONFLICT ("ownerCoupleId") WHERE "ownerCoupleId" IS NOT NULL DO UPDATE SET
             "guestId" = EXCLUDED."guestId", "riddleText" = EXCLUDED."riddleText", "targetKind" = EXCLUDED."targetKind",
             "targetGuestIds" = EXCLUDED."targetGuestIds", "targetCoupleId" = EXCLUDED."targetCoupleId", "active" = TRUE`,
          [assignmentId, ownerIds[0], ownerCoupleId, riddleText, targetKind, targetIds, targetCoupleId],
        );
      } else {
        await queryRunner.query(
          `INSERT INTO "RiddleAssignment" ("id", "guestId", "ownerCoupleId", "riddleText", "targetKind", "targetGuestIds", "targetCoupleId", "active")
           VALUES ($1, $2, NULL, $3, $4, $5, $6, TRUE)
           ON CONFLICT ("guestId") DO UPDATE SET "riddleText" = EXCLUDED."riddleText", "targetKind" = EXCLUDED."targetKind",
             "targetGuestIds" = EXCLUDED."targetGuestIds", "targetCoupleId" = EXCLUDED."targetCoupleId", "active" = TRUE`,
          [assignmentId, ownerIds[0], riddleText, targetKind, targetIds, targetCoupleId],
        );
      }
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const { ownerLogins } of assignments) {
      const assignmentId = id(`assignment:${[...ownerLogins].map(normalized).sort().join(':')}`);
      await queryRunner.query(`DELETE FROM "RiddleAssignment" WHERE "id" = $1`, [assignmentId]);
    }
  }
}
