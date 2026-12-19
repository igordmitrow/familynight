import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { extname, join, resolve } from 'node:path';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const mediaDirectory = () => resolve(process.cwd(), process.env.MEDIA_DIR ?? '../../.uploads');
const cacheDirectory = () => resolve(process.cwd(), process.env.MEDIA_CACHE_DIR ?? join(process.env.MEDIA_DIR ?? '../../.uploads', 'cache'));

type TelegramResponse<T> = {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
  parameters?: { retry_after?: number };
};
type TelegramDocument = { document?: { file_id?: string } };
type TelegramPhoto = { photo?: Array<{ file_id?: string }> };
type TelegramFile = { file_path?: string };

@Injectable()
export class ImageStoreService {
  private readonly pendingDownloads = new Map<string, Promise<{ buffer: Buffer; mimeType: string }>>();
  private sendQueue: Promise<void> = Promise.resolve();
  private lastSendAt = 0;

  private get botToken() {
    return process.env.TELEGRAM_BOT_TOKEN;
  }

  private get storageChatId() {
    return process.env.TELEGRAM_STORAGE_CHAT_ID;
  }

  async storeImage(buffer: Buffer, mimeType: string): Promise<{ original: string; preview: string | null }> {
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

    const payload = await this.sendTelegram<TelegramDocument>('sendDocument', form);
    const fileId = payload.result?.document?.file_id;
    if (!payload.ok || !fileId) {
      throw new ServiceUnavailableException('Не вдалося зберегти фото в Telegram-сховищі.');
    }

    let preview: string | null = null;
    try {
      preview = await this.storePreviewImage(buffer, mimeType);
    } catch (error) {
      console.error(`Не вдалося створити прев’ю фото; оригінал збережено: ${error instanceof Error ? error.message : String(error)}`);
    }

    // Telegram file URLs contain the bot token and expire, so persist only file_id.
    return { original: `telegram:${mimeType}:${fileId}`, preview };
  }

  async storePreviewImage(buffer: Buffer, mimeType: string, preferredSizeIndex = 1): Promise<string> {
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      throw new ServiceUnavailableException('Непідтримуваний формат фото для сховища.');
    }
    if (!this.botToken || !this.storageChatId) {
      throw new ServiceUnavailableException('Telegram-сховище не налаштоване.');
    }
    const extension = mimeType === 'image/jpeg' ? '.jpg' : mimeType === 'image/png' ? '.png' : '.webp';
    // Telegram's sendPhoto creates a compressed, display-sized copy for the gallery.
    const photoForm = new FormData();
    photoForm.append('chat_id', this.storageChatId);
    photoForm.append('photo', new Blob([new Uint8Array(buffer)], { type: mimeType }), `${randomUUID()}${extension}`);
    const photoPayload = await this.sendTelegram<TelegramPhoto>('sendPhoto', photoForm);
    // Prefer the requested Telegram size; fall back to the last available size.
    const sizes = photoPayload.result?.photo;
    const previewId = sizes?.[preferredSizeIndex]?.file_id ?? sizes?.at(-1)?.file_id;
    if (!photoPayload.ok || !previewId) {
      const reason = photoPayload.description ?? (!photoPayload.ok ? 'Telegram не прийняв фото.' : 'Telegram не повернув жодного file_id фото.');
      throw new ServiceUnavailableException(`Не вдалося створити прев’ю фото в Telegram-сховищі${photoPayload.error_code ? ` (${photoPayload.error_code})` : ''}: ${reason}`);
    }

    // Telegram file URLs contain the bot token and expire, so persist only file_id.
    return `telegram:image/jpeg:${previewId}`;
  }

  private async sendTelegram<T>(method: string, form: FormData): Promise<TelegramResponse<T>> {
    let release!: () => void;
    const previous = this.sendQueue;
    this.sendQueue = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    try {
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const spacing = 1_100 - (Date.now() - this.lastSendAt);
        if (spacing > 0) await new Promise((resolve) => setTimeout(resolve, spacing));
        this.lastSendAt = Date.now();

        const response = await fetch(`https://api.telegram.org/bot${this.botToken}/${method}`, {
          method: 'POST', body: form, signal: AbortSignal.timeout(30_000),
        });
        const payload = await response.json() as TelegramResponse<T>;
        if (response.status !== 429 && payload.error_code !== 429) return payload;

        const retryAfter = Math.max(1, payload.parameters?.retry_after ?? 1);
        if (attempt === 5) {
          throw new ServiceUnavailableException(`Telegram обмежив частоту запитів; повторіть спробу через ${retryAfter} с.`);
        }
        await new Promise((resolve) => setTimeout(resolve, retryAfter * 1_000));
      }
      throw new ServiceUnavailableException('Не вдалося надіслати фото в Telegram-сховище.');
    } finally {
      release();
    }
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
