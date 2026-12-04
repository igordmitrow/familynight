import { BadRequestException, Body, ConflictException, Controller, Get, Headers, HttpCode, HttpStatus, NotFoundException, Param, Post, Req, Res, UnauthorizedException, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import { memoryStorage } from 'multer';
import { In } from 'typeorm';
import { GuestAuthService } from './guest-auth.service.js';
import { DatabaseService } from './database.service.js';
import { PhotoStatus, PhotoSubmission } from './entities.js';
import { ImageStoreService } from './image-store.service.js';
import { PushService } from './push.controller.js';
import { assignmentForGuest, guestCoupleMap } from './couples.js';

const MAX_SIZE = 15 * 1024 * 1024;
const allowedMime = new Set(['image/jpeg', 'image/png', 'image/webp']);
function detectImage(bytes: Buffer) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: 'image/jpeg' };
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return { mime: 'image/png' };
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return { mime: 'image/webp' };
  return null;
}

@Controller('photos')
export class PhotosController {
  constructor(private readonly auth: GuestAuthService, private readonly db: DatabaseService, private readonly imageStore: ImageStoreService) {}
  @Post('upload') @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FileInterceptor('photo', { storage: memoryStorage(), limits: { fileSize: MAX_SIZE, files: 1 }, fileFilter: (_req, file, callback) => callback(null, allowedMime.has(file.mimetype)) }))
  async upload(@Req() request: Request, @UploadedFile() file?: Express.Multer.File) {
    const guestId = await this.auth.guestIdFromRequest(request);
    const partnerId = (await guestCoupleMap(this.db)).get(guestId);
    const previous = await this.db.repo(PhotoSubmission).findOne({ where: { guestId: In(partnerId ? [guestId, partnerId] : [guestId]) }, order: { submittedAt: 'DESC' } });
    if (previous?.status === PhotoStatus.APPROVED) throw new ConflictException('Ваше фото вже схвалено — дякуємо! Повторне завантаження недоступне.');
    if (previous?.status === PhotoStatus.PENDING) throw new ConflictException('Фото вже очікує на перевірку. Ми повідомимо, коли організатор його перегляне.');
    if (!file) throw new BadRequestException('Додайте фото у форматі JPG, PNG або WebP (до 15 МБ).');
    const detected = detectImage(file.buffer); if (!detected || detected.mime !== file.mimetype) throw new BadRequestException('Файл не відповідає формату зображення.');
    const assignment = await assignmentForGuest(this.db, guestId);
    if (!assignment) throw new BadRequestException('Для вашого профілю ще не призначили загадку.');
    const objectKey = await this.imageStore.storeImage(file.buffer, detected.mime);
    const repo = this.db.repo(PhotoSubmission); const submission = await repo.save(repo.create({ guestId, assignmentId: assignment.id, objectKey, caption: null, status: PhotoStatus.PENDING, reviewedAt: null }));
    return { id: submission.id, status: submission.status, submittedAt: submission.submittedAt };
  }
  @Get('mine') async mySubmission(@Req() request: Request) {
    const guestId = await this.auth.guestIdFromRequest(request);
    const partnerId = (await guestCoupleMap(this.db)).get(guestId);
    const photo = await this.db.repo(PhotoSubmission).findOne({ where: { guestId: In(partnerId ? [guestId, partnerId] : [guestId]) }, order: { submittedAt: 'DESC' }, select: { id: true, status: true, submittedAt: true, reviewedAt: true } });
    return photo ?? { status: 'NONE', submittedAt: null, reviewedAt: null };
  }
  @Get() async gallery(@Req() request: Request) {
    await this.auth.guestIdFromRequest(request);
    const records = await this.db.repo(PhotoSubmission).find({ where: { status: PhotoStatus.APPROVED }, order: { submittedAt: 'DESC' }, relations: { assignment: true, guest: true } });
    return records.map((p) => ({ id: p.id, caption: p.caption, submittedAt: p.submittedAt, assignment: { riddleText: p.assignment.riddleText }, guest: { displayName: p.guest.displayName } }));
  }
  @Get(':id/file') async file(@Param('id') id: string, @Req() request: Request, @Res() response: Response) {
    await this.auth.guestIdFromRequest(request);
    const photo = await this.db.repo(PhotoSubmission).findOne({ where: { id, status: PhotoStatus.APPROVED }, select: { objectKey: true } });
    if (!photo) throw new NotFoundException('Фото не знайдено.');
    const image = await this.imageStore.readImage(photo.objectKey);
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
    return records.map((p) => ({ ...p, guest: { id: p.guest.id, displayName: p.guest.displayName }, assignment: { riddleText: p.assignment.riddleText, targetKind: p.assignment.targetKind } }));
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
      const recipients = [...new Set([photo.guestId, ...(partnerId ? [partnerId] : [])])];
      const results = await Promise.all(recipients.map((recipient) => this.push.notifyGuest(recipient, approved ? 'Фото схвалено' : 'Результат перевірки фото', approved ? 'Ваше спільне фото схвалили й додали до галереї.' : 'Організатор переглянув спільне фото. Перевірте результат у гостьовому кабінеті.', '/?tab=mission')));
      push = results.reduce((total, result) => ({ sent: total.sent + result.sent, failed: total.failed + result.failed, subscriptions: total.subscriptions + result.subscriptions }), push);
    }
    return { id, status: photo.status, caption: photo.caption, reviewedAt: photo.reviewedAt, push };
  }
}
