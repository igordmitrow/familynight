import { MigrationInterface, QueryRunner } from 'typeorm';

type GuestRow = { id: string };
type RiddleRow = {
  id: string;
  riddleText: string;
  targetKind: string;
  targetGuestIds: string[];
  targetCoupleId: string | null;
};

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

export class SwapRiddleTargets1000000000040 implements MigrationInterface {
  name = 'SwapRiddleTargets1000000000040';

  async up(queryRunner: QueryRunner): Promise<void> {
    const findGuest = async (login: string) => {
      const rows = (await queryRunner.query(
        `SELECT "id" FROM "Guest" WHERE lower("login") = lower($1)`,
        [login],
      )) as GuestRow[];
      if (!rows[0]) throw new Error(`Guest ${login} does not exist`);
      return rows[0].id;
    };

    const findAssignmentId = async (ownerIds: string[]) => {
      const rows = (ownerIds.length === 1
        ? await queryRunner.query(
          `SELECT "id" FROM "RiddleAssignment" WHERE "guestId" = $1 AND "ownerCoupleId" IS NULL`,
          [ownerIds[0]],
        )
        : await queryRunner.query(
          `SELECT a."id" FROM "RiddleAssignment" a
           JOIN "GuestCoupleMember" cm ON cm."coupleId" = a."ownerCoupleId"
           WHERE cm."guestId" = ANY($1::text[])
           GROUP BY a."id" HAVING count(DISTINCT cm."guestId") = 2`,
          [ownerIds],
        )) as { id: string }[];
      if (!rows[0]) throw new Error(`Assignment for ${ownerIds.join(', ')} does not exist`);
      return rows[0].id;
    };

    const idmytrov = await findGuest('idmytrov');
    const vkarpov = await findGuest('vkarpov');
    const akarpova = await findGuest('akarpova');
    const nvialyi = await findGuest('nvialyi');
    const jkeck = await findGuest('jkeck');
    const rnikishin = await findGuest('rnikishin');
    const vzehria = await findGuest('vzehria');

    // хто відгадує -> кого має відгадувати (після міграції)
    const plan = [
      { label: 'idmytrov', owner: [idmytrov], target: [vkarpov, akarpova] },
      { label: 'family', owner: [vkarpov, akarpova], target: [idmytrov] },
      { label: 'nvialyi', owner: [nvialyi], target: [jkeck] },
      { label: 'jkeck', owner: [jkeck], target: [nvialyi] },
      { label: 'rnikishin', owner: [rnikishin], target: [vzehria] },
      { label: 'vzehria', owner: [vzehria], target: [rnikishin] },
    ];

    type PlanItem = { label: string; owner: string[]; target: string[] };
type OwnerItem = PlanItem & { assignmentId: string };

const owners: OwnerItem[] = [];
for (const p of plan as PlanItem[]) {
  owners.push({ ...p, assignmentId: await findAssignmentId(p.owner) });
}

    // Читаємо ВСІ загадки до будь-яких змін
    const riddles = (await queryRunner.query(
      `SELECT "id", "riddleText", "targetKind", "targetGuestIds", "targetCoupleId"
       FROM "RiddleAssignment" WHERE "id" = ANY($1::text[])`,
      [owners.map((o) => o.assignmentId)],
    )) as RiddleRow[];

    const moves = owners.map((o) => {
      const matches = riddles.filter((r) => sameSet(r.targetGuestIds, o.target));
      if (matches.length !== 1) {
        throw new Error(
          `Cannot find exactly one riddle about target of ${o.label} (found ${matches.length})`,
        );
      }
      return { ownerAssignmentId: o.assignmentId, source: matches[0] };
    });

    for (const { ownerAssignmentId, source } of moves) {
      if (source.id === ownerAssignmentId) continue; // уже на місці
      await queryRunner.query(
        `UPDATE "RiddleAssignment"
         SET "riddleText" = $2,
             "targetKind" = $3::"TargetKind",
             "targetGuestIds" = $4::text[],
             "targetCoupleId" = $5
         WHERE "id" = $1`,
        [ownerAssignmentId, source.riddleText, source.targetKind, source.targetGuestIds, source.targetCoupleId],
      );
    }
  }

  async down(): Promise<void> {
    // Попередній розподіл не відновити без знімка.
  }
}