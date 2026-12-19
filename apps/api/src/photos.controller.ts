import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Headers, HttpCode, HttpStatus, NotFoundException, Param, Post, Req, Res, UnauthorizedException, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import { memoryStorage } from 'multer';
import { In, IsNull } from 'typeorm';
import { GuestAuthService } from './guest-auth.service.js';
import { DatabaseService } from './database.service.js';
import { Guest, GuestCoupleMember, PhotoLike, PhotoStatus, PhotoSubmission, RiddleAssignment } from './entities.js';
import { ImageStoreService } from './image-store.service.js';
import { PushService } from './push.controller.js';
import { assignmentForGuest, guestCoupleMap } from './couples.js';
import { isRiddleReleased } from './riddle-release.js';

const MAX_SIZE = 15 * 1024 * 1024;
const allowedMime = new Set(['image/jpeg', 'image/png', 'image/webp']);
function detectImage(bytes: Buffer) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: 'image/jpeg' };
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return { mime: 'image/png' };
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return { mime: 'image/webp' };
  return null;
}

async function hasSolvedRiddle(db: DatabaseService, guestIds: string[]) {
  const rows = await db.query<{ solved: boolean }[]>(
    `SELECT EXISTS (
       SELECT 1
       FROM "PhotoSubmission" photo
       LEFT JOIN "RiddleAssignment" assignment ON assignment."id" = photo."assignmentId"
       LEFT JOIN "GuestCoupleMember" owner_member ON owner_member."coupleId" = assignment."ownerCoupleId"
       LEFT JOIN "GuestCoupleMember" target_member ON target_member."coupleId" = assignment."targetCoupleId"
       WHERE photo."status" = $2
         AND (
           photo."guestId" = ANY($1::text[])
           OR assignment."targetGuestIds" && $1::text[]
           OR owner_member."guestId" = ANY($1::text[])
           OR target_member."guestId" = ANY($1::text[])
         )
     ) AS solved`,
    [guestIds, PhotoStatus.APPROVED],
  );
  return Boolean(rows[0]?.solved);
}

@Controller('photos')
export class PhotosController {
  constructor(private readonly auth: GuestAuthService, private readonly db: DatabaseService, private readonly imageStore: ImageStoreService) {}
  @Post('upload') @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FileInterceptor('photo', { storage: memoryStorage(), limits: { fileSize: MAX_SIZE, files: 1 }, fileFilter: (_req, file, callback) => callback(null, allowedMime.has(file.mimetype)) }))
  async upload(@Req() request: Request, @UploadedFile() file?: Express.Multer.File) {
    const guestId = await this.auth.guestIdFromRequest(request);
    if (!isRiddleReleased()) throw new ForbiddenException('Загадка відкриється 19 грудня об 11:00 за київським часом.');
    const partnerId = (await guestCoupleMap(this.db)).get(guestId);
    const uploaderIds = partnerId ? [guestId, partnerId] : [guestId];
    const photoRepo = this.db.repo(PhotoSubmission);
    const [previous, solved] = await Promise.all([
      photoRepo.findOne({ where: { guestId: In(uploaderIds) }, order: { submittedAt: 'DESC' } }),
      hasSolvedRiddle(this.db, uploaderIds),
    ]);
    if (previous?.status === PhotoStatus.PENDING) throw new ConflictException('Фото вже очікує на перевірку. Ми повідомимо, коли організатор його перегляне.');
    if (!file) throw new BadRequestException('Додайте фото у форматі JPG, PNG або WebP (до 15 МБ).');
    const detected = detectImage(file.buffer); if (!detected || detected.mime !== file.mimetype) throw new BadRequestException('Файл не відповідає формату зображення.');
    const assignment = solved ? null : await assignmentForGuest(this.db, guestId);
    if (!solved && !assignment) throw new BadRequestException('Для вашого профілю ще не призначили загадку.');
    const { original: objectKey, preview: previewObjectKey } = await this.imageStore.storeImage(file.buffer, detected.mime);
    const status = solved ? PhotoStatus.APPROVED : PhotoStatus.PENDING;
    const submission = await photoRepo.save(photoRepo.create({ guestId, assignmentId: assignment?.id ?? null, objectKey, previewObjectKey, caption: null, status, reviewedAt: solved ? new Date() : null }));
    return { id: submission.id, status: submission.status, submittedAt: submission.submittedAt, addedToGallery: solved };
  }
  @Get('mine') async mySubmission(@Req() request: Request) {
    const guestId = await this.auth.guestIdFromRequest(request);
    const partnerId = (await guestCoupleMap(this.db)).get(guestId);
    const guestIds = partnerId ? [guestId, partnerId] : [guestId];
    const [photo, hasSolved] = await Promise.all([
      this.db.repo(PhotoSubmission).findOne({ where: { guestId: In(guestIds) }, order: { submittedAt: 'DESC' }, select: { id: true, status: true, submittedAt: true, reviewedAt: true } }),
      hasSolvedRiddle(this.db, guestIds),
    ]);
    return photo ? { ...photo, hasSolved } : { status: 'NONE', submittedAt: null, reviewedAt: null, hasSolved };
  }
  @Get() async gallery(@Req() request: Request) {
    const guestId = await this.auth.guestIdFromRequest(request);
    const limit = 6;
    const rawOffset = Number(request.query.offset ?? 0);
    const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.floor(rawOffset)) : 0;
    const [records, total] = await this.db.repo(PhotoSubmission).findAndCount({ where: { status: PhotoStatus.APPROVED }, order: { submittedAt: 'DESC', id: 'DESC' }, relations: { assignment: true, guest: true }, skip: offset, take: limit });
    const photoIds = records.map((photo) => photo.id);
    const likeCounts = photoIds.length
      ? await this.db.repo(PhotoLike).createQueryBuilder('like').select('like.photoId', 'photoId').addSelect('COUNT(*)', 'count').where('like.photoId IN (:...photoIds)', { photoIds }).groupBy('like.photoId').getRawMany<{ photoId: string; count: string }>()
      : [];
    const likesByPhoto = new Map(likeCounts.map((row) => [row.photoId, Number(row.count)]));
    const likedByMe = new Set(photoIds.length
      ? (await this.db.repo(PhotoLike).find({ where: { guestId, photoId: In(photoIds) }, select: { photoId: true } })).map((like) => like.photoId)
      : []);
    const riddleReleased = isRiddleReleased();
    const participantIds = riddleReleased
      ? [...new Set(records.flatMap((photo) => [photo.guestId, ...(photo.assignment?.targetGuestIds ?? [])]))]
      : [];
    const memberships = participantIds.length
      ? await this.db.repo(GuestCoupleMember).find({ where: { guestId: In(participantIds) } })
      : [];
    const coupleIds = [...new Set(memberships.map((membership) => membership.coupleId))];
    const relatedAssignments = participantIds.length
      ? await this.db.repo(RiddleAssignment).find({
          where: [
            { guestId: In(participantIds), active: true, ownerCoupleId: IsNull() },
            ...(coupleIds.length ? [{ ownerCoupleId: In(coupleIds), active: true }] : []),
          ],
        })
      : [];
    const membershipByGuest = new Map(memberships.map((membership) => [membership.guestId, membership]));
    const assignmentForParticipant = (id: string) => {
      const membership = membershipByGuest.get(id);
      const shared = membership && relatedAssignments.find((assignment) => assignment.ownerCoupleId === membership.coupleId);
      return shared ?? relatedAssignments.find((assignment) => assignment.guestId === id && assignment.ownerCoupleId === null) ?? null;
    };
    const riddlesByPhoto = new Map<string, RiddleAssignment[]>();
    for (const photo of records) {
      const riddles: RiddleAssignment[] = photo.assignment ? [photo.assignment] : [];
      for (const targetId of photo.assignment?.targetGuestIds ?? []) {
        const counterpart = assignmentForParticipant(targetId);
        if (counterpart && !riddles.some((riddle) => riddle.id === counterpart.id)) riddles.push(counterpart);
        if (riddles.length === 2) break;
      }
      riddlesByPhoto.set(photo.id, riddles.slice(0, 2));
    }
    const targetIds = riddleReleased
      ? [...new Set([...riddlesByPhoto.values()].flatMap((riddles) => riddles.flatMap((riddle) => riddle.targetGuestIds ?? [])))]
      : [];
    const targets = targetIds.length
      ? await this.db.repo(Guest).find({ where: { id: In(targetIds) }, select: { id: true, displayName: true, familyName: true } })
      : [];
    const namesById = new Map(targets.map((target) => [target.id, [target.displayName, target.familyName].filter(Boolean).join(' ')]));
    const photos = records.map((p) => ({
      id: p.id,
      caption: p.caption,
      submittedAt: p.submittedAt,
      likeCount: likesByPhoto.get(p.id) ?? 0,
      likedByMe: likedByMe.has(p.id),
      assignment: riddleReleased && p.assignment ? {
        riddleText: p.assignment.riddleText,
        targetNames: (p.assignment.targetGuestIds ?? []).map((id) => namesById.get(id)).filter((name): name is string => Boolean(name)),
      } : null,
      riddles: (riddlesByPhoto.get(p.id) ?? []).map((riddle) => ({
        riddleText: riddle.riddleText,
        targetNames: (riddle.targetGuestIds ?? []).map((id) => namesById.get(id)).filter((name): name is string => Boolean(name)),
      })),
      guest: { displayName: p.guest.displayName },
    }));
    return { photos, hasMore: offset + records.length < total };
  }
  @Post(':id/like') async toggleLike(@Param('id') id: string, @Req() request: Request) {
    const guestId = await this.auth.guestIdFromRequest(request);
    const photo = await this.db.repo(PhotoSubmission).findOneBy({ id, status: PhotoStatus.APPROVED });
    if (!photo) throw new NotFoundException('Фото не знайдено.');
    const likes = this.db.repo(PhotoLike);
    const existing = await likes.findOneBy({ photoId: id, guestId });
    if (existing) await likes.delete(existing.id);
    else await likes.save(likes.create({ photoId: id, guestId }));
    return { likedByMe: !existing, likeCount: await likes.countBy({ photoId: id }) };
  }
  @Get(':id/file') async file(@Param('id') id: string, @Req() request: Request, @Res() response: Response) {
    await this.auth.guestIdFromRequest(request);
    const preview = request.query.variant === 'preview';
    const photo = await this.db.repo(PhotoSubmission).findOne({ where: { id, status: PhotoStatus.APPROVED }, select: { objectKey: true, previewObjectKey: true } });
    if (!photo) throw new NotFoundException('Фото не знайдено.');
    const image = await this.imageStore.readImage(preview ? photo.previewObjectKey ?? photo.objectKey : photo.objectKey);
    response.setHeader('Cache-Control', 'private, max-age=300'); response.setHeader('X-Content-Type-Options', 'nosniff');
    response.type(image.mimeType).send(image.buffer);
  }
}

@Controller('organizer/photos')
export class PhotoModerationController {
  constructor(private readonly auth: GuestAuthService, private readonly db: DatabaseService, private readonly imageStore: ImageStoreService, private readonly push: PushService) {}
  @Get() async pending(@Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    const records = await this.db.repo(PhotoSubmission).find({ where: { status: PhotoStatus.PENDING }, order: { submittedAt: 'ASC' }, relations: { guest: true, assignment: true } });
    const targetIds = [...new Set(records.flatMap((photo) => photo.assignment?.targetGuestIds ?? []))];
    const targets = targetIds.length
      ? await this.db.repo(Guest).find({ where: { id: In(targetIds) }, select: { id: true, displayName: true, familyName: true } })
      : [];
    const namesById = new Map(targets.map((target) => [target.id, [target.displayName, target.familyName].filter(Boolean).join(' ')]));
    return records.map((p) => ({
      ...p,
      guest: { id: p.guest.id, displayName: p.guest.displayName, familyName: p.guest.familyName, fullName: [p.guest.displayName, p.guest.familyName].filter(Boolean).join(' ') },
      assignment: p.assignment ? {
        riddleText: p.assignment.riddleText,
        targetKind: p.assignment.targetKind,
        targetNames: (p.assignment.targetGuestIds ?? []).map((id) => namesById.get(id)).filter((name): name is string => Boolean(name)),
      } : null,
    }));
  }
  @Get(':id/file') async reviewFile(@Param('id') id: string, @Headers('x-organizer-key') key: string | undefined, @Res() response: Response) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    const photo = await this.db.repo(PhotoSubmission).findOne({ where: { id }, select: { objectKey: true } }); if (!photo) throw new NotFoundException('Фото не знайдено.');
    const image = await this.imageStore.readImage(photo.objectKey);
    response.setHeader('Cache-Control', 'private, no-store'); response.setHeader('X-Content-Type-Options', 'nosniff');
    response.type(image.mimeType).send(image.buffer);
  }
  @Post(':id/review') async review(@Param('id') id: string, @Body() body: { status?: 'APPROVED' | 'REJECTED'; caption?: string }, @Headers('x-organizer-key') key?: string) {
    if (!(await this.auth.authorizeOrganizer(key))) throw new UnauthorizedException();
    if (!['APPROVED','REJECTED'].includes(body?.status ?? '') || (body.caption?.length ?? 0) > 300) throw new BadRequestException('Вкажіть статус та підпис до 300 символів.');
    const repo = this.db.repo(PhotoSubmission); const photo = await repo.findOneBy({ id }); if (!photo) throw new NotFoundException('Фото не знайдено.');
    const previousStatus = photo.status;
    photo.status = body.status as PhotoStatus; photo.caption = body.caption?.trim() || null; photo.reviewedAt = new Date(); await repo.save(photo);
    let push = { sent: 0, failed: 0, subscriptions: 0 };
    if (previousStatus !== photo.status) {
      const approved = photo.status === PhotoStatus.APPROVED;
      const partnerId = (await guestCoupleMap(this.db)).get(photo.guestId);
      const assignment = photo.assignmentId
        ? await this.db.repo(RiddleAssignment).findOneBy({ id: photo.assignmentId })
        : null;
      const coupleIds = [assignment?.ownerCoupleId, assignment?.targetCoupleId].filter((id): id is string => Boolean(id));
      const coupleMembers = coupleIds.length
        ? await this.db.repo(GuestCoupleMember).find({ where: { coupleId: In(coupleIds) }, select: { guestId: true } })
        : [];
      const recipients = [...new Set([
        photo.guestId,
        ...(partnerId ? [partnerId] : []),
        ...(approved ? assignment?.targetGuestIds ?? [] : []),
        ...coupleMembers.map((member) => member.guestId),
      ])];
      const results = await Promise.all(recipients.map((recipient) => this.push.notifyGuest(recipient, approved ? 'Фото схвалено' : 'Результат перевірки фото', approved ? 'Ваше спільне фото схвалили й додали до галереї.' : 'Організатор переглянув спільне фото. Перевірте результат у гостьовому кабінеті.', '/?tab=mission')));
      push = results.reduce((total, result) => ({ sent: total.sent + result.sent, failed: total.failed + result.failed, subscriptions: total.subscriptions + result.subscriptions }), push);
    }
    return { id, status: photo.status, caption: photo.caption, reviewedAt: photo.reviewedAt, push };
  }
}
