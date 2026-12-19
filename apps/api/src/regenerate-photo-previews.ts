import dataSource from './data-source.js';
import { ImageStoreService } from './image-store.service.js';
import sharp from 'sharp';

async function compressForTelegram(buffer: Buffer): Promise<Buffer> {
  const maxBytes = 9 * 1024 * 1024;
  for (const size of [2560, 2048, 1600, 1280]) {
    for (const quality of [82, 70, 58, 46]) {
      const compressed = await sharp(buffer)
        .rotate()
        .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#ffffff' })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer();
      if (compressed.length <= maxBytes) return compressed;
    }
  }
  throw new Error('Не вдалося стиснути фото до ліміту Telegram.');
}

async function main() {
  const preferredSizeIndex = process.argv.includes('--third-size') ? 2 : 1;
  const missingOnly = process.argv.includes('--missing-only');
  await dataSource.initialize();
  const imageStore = new ImageStoreService();
  let completed = 0;
  let failed = 0;
  try {
    const photos = await dataSource.query<Array<{ id: string; objectKey: string }>>(
      `SELECT "id", "objectKey" FROM "PhotoSubmission" ${missingOnly ? 'WHERE "previewObjectKey" IS NULL ' : ''}ORDER BY "submittedAt", "id"`,
    );
    console.log(`Знайдено фото для ${missingOnly ? 'створення відсутнього' : 'перегенерації'} прев’ю: ${photos.length}; розмір Telegram №${preferredSizeIndex + 1}`);
    for (const photo of photos) {
      try {
        const original = await imageStore.readImage(photo.objectKey);
        let previewObjectKey: string;
        try {
          previewObjectKey = await imageStore.storePreviewImage(original.buffer, original.mimeType, preferredSizeIndex);
        } catch (firstError) {
          console.warn(`Звичайний sendPhoto не пройшов для фото ${photo.id}; стискаю та повторюю: ${firstError instanceof Error ? firstError.message : String(firstError)}`);
          const compressed = await compressForTelegram(original.buffer);
          previewObjectKey = await imageStore.storePreviewImage(compressed, 'image/jpeg', preferredSizeIndex);
        }
        await dataSource.query(
          `UPDATE "PhotoSubmission" SET "previewObjectKey" = $1 WHERE "id" = $2`,
          [previewObjectKey, photo.id],
        );
        completed += 1;
        console.log(`Перегенеровано прев’ю ${completed}/${photos.length}`);
      } catch (error) {
        failed += 1;
        console.error(`Не вдалося перегенерувати прев’ю для фото ${photo.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    console.log(`Завершено: ${completed}; помилок: ${failed}`);
    if (failed) process.exitCode = 1;
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
