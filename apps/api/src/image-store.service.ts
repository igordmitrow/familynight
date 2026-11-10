import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { extname, join, resolve } from 'node:path';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const mediaDirectory = () => resolve(process.cwd(), process.env.MEDIA_DIR ?? '../../.uploads');
const cacheDirectory = () => resolve(process.cwd(), process.env.MEDIA_CACHE_DIR ?? join(process.env.MEDIA_DIR ?? '../../.uploads', 'cache'));

type TelegramResponse<T> = { ok: boolean; result?: T; description?: string };
type TelegramDocument = { document?: { file_id?: string } };
type TelegramFile = { file_path?: string };

@Injectable()
export class ImageStoreService {
  private readonly pendingDownloads = new Map<string, Promise<{ buffer: Buffer; mimeType: string }>>();

  private get botToken() {
    return process.env.TELEGRAM_BOT_TOKEN;
  }

  private get storageChatId() {
    return process.env.TELEGRAM_STORAGE_CHAT_ID;
  }

  async storeImage(buffer: Buffer, mimeType: string): Promise<string> {
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      throw new ServiceUnavailableException('Непідтримуваний формат фото для сховища.');
    }
    if (!this.botToken || !this.storageChatId) {
      throw new ServiceUnavailableException('Telegram-сховище не налаштоване.');
    }

    const extension = mimeType === 'image/jpeg' ? '.jpg' : mimeType === 'image/png' ? '.png' : '.webp';
    const form = new FormData();
    form.append('chat_id', this.storageChatId);
    form.append('document', new Blob([new Uint8Array(buffer)], { type: mimeType }), `${randomUUID()}${extension}`);

    const response = await fetch(`https://api.telegram.org/bot${this.botToken}/sendDocument`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
    const payload = await response.json() as TelegramResponse<TelegramDocument>;
    const fileId = payload.result?.document?.file_id;
    if (!response.ok || !payload.ok || !fileId) {
      throw new ServiceUnavailableException('Не вдалося зберегти фото в Telegram-сховищі.');
    }

    // Telegram file URLs contain the bot token and expire, so persist only file_id.
    return `telegram:${mimeType}:${fileId}`;
  }

  async readImage(objectKey: string): Promise<{ buffer: Buffer; mimeType: string }> {
    if (!objectKey.startsWith('telegram:')) {
      return this.readLegacyLocalImage(objectKey);
    }

    const [, mimeType] = objectKey.split(':');
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      throw new ServiceUnavailableException('Некоректний ключ фото в Telegram-сховищі.');
    }

    const cachePath = this.cachePath(objectKey, mimeType);
    try {
      return { buffer: await readFile(cachePath), mimeType };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }

    const pending = this.pendingDownloads.get(cachePath);
    if (pending) return pending;
    const download = this.downloadAndCache(objectKey, mimeType, cachePath);
    this.pendingDownloads.set(cachePath, download);
    try {
      return await download;
    } finally {
      this.pendingDownloads.delete(cachePath);
    }
  }

  private cachePath(objectKey: string, mimeType: string) {
    const extension = mimeType === 'image/jpeg' ? '.jpg' : mimeType === 'image/png' ? '.png' : '.webp';
    const cacheKey = createHash('sha256').update(objectKey).digest('hex');
    return join(cacheDirectory(), `${cacheKey}${extension}`);
  }

  private async downloadAndCache(objectKey: string, mimeType: string, cachePath: string) {
    const image = await this.downloadTelegramImage(objectKey);
    await mkdir(cacheDirectory(), { recursive: true });
    const temporaryPath = `${cachePath}.${randomUUID()}.tmp`;
    await writeFile(temporaryPath, image.buffer, { flag: 'wx' });
    await rename(temporaryPath, cachePath);
    return { buffer: image.buffer, mimeType };
  }

  private async downloadTelegramImage(objectKey: string): Promise<{ buffer: Buffer; mimeType: string }> {
    if (!this.botToken) throw new ServiceUnavailableException('Telegram-сховище не налаштоване.');
    const [, mimeType, ...fileIdParts] = objectKey.split(':');
    const fileId = fileIdParts.join(':');
    if (!ALLOWED_MIME_TYPES.has(mimeType) || !fileId) {
      throw new ServiceUnavailableException('Некоректний ключ фото в Telegram-сховищі.');
    }

    const apiBase = `https://api.telegram.org/bot${this.botToken}`;
    const fileResponse = await fetch(`${apiBase}/getFile?file_id=${encodeURIComponent(fileId)}`, {
      signal: AbortSignal.timeout(15_000),
    });
    const filePayload = await fileResponse.json() as TelegramResponse<TelegramFile>;
    const filePath = filePayload.result?.file_path;
    if (!fileResponse.ok || !filePayload.ok || !filePath) {
      throw new ServiceUnavailableException('Не вдалося отримати фото з Telegram-сховища.');
    }

    const download = await fetch(`https://api.telegram.org/file/bot${this.botToken}/${filePath}`, {
      signal: AbortSignal.timeout(30_000),
    });
    if (!download.ok) throw new ServiceUnavailableException('Не вдалося завантажити фото з Telegram-сховища.');
    return { buffer: Buffer.from(await download.arrayBuffer()), mimeType };
  }

  private async readLegacyLocalImage(objectKey: string): Promise<{ buffer: Buffer; mimeType: string }> {
    const directory = mediaDirectory();
    const path = resolve(directory, objectKey);
    if (!path.startsWith(`${directory}/`) || extname(path) !== extname(objectKey)) {
      throw new ServiceUnavailableException('Некоректний ключ локального фото.');
    }
    const extension = extname(path).toLowerCase();
    const mimeType = extension === '.jpg' || extension === '.jpeg'
      ? 'image/jpeg'
      : extension === '.png' ? 'image/png' : extension === '.webp' ? 'image/webp' : null;
    if (!mimeType) throw new ServiceUnavailableException('Невідомий формат локального фото.');
    return { buffer: await readFile(path), mimeType };
  }

}
