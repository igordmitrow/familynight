import dataSource from './data-source.js';
import { ImageStoreService } from './image-store.service.js';

async function main() {
  await dataSource.initialize();
  const imageStore = new ImageStoreService();
  let completed = 0;
  let failed = 0;
  try {
    const photos = await dataSource.query<Array<{ id: string; objectKey: string }>>(
      `SELECT "id", "objectKey" FROM "PhotoSubmission" WHERE "previewObjectKey" IS NULL ORDER BY "submittedAt", "id"`,
    );
    console.log(`Знайдено фото без прев’ю: ${photos.length}`);
    for (const photo of photos) {
      try {
        const original = await imageStore.readImage(photo.objectKey);
        const previewObjectKey = await imageStore.storePreviewImage(original.buffer, original.mimeType);
        await dataSource.query(
          `UPDATE "PhotoSubmission" SET "previewObjectKey" = $1 WHERE "id" = $2 AND "previewObjectKey" IS NULL`,
          [previewObjectKey, photo.id],
        );
        completed += 1;
        console.log(`Створено прев’ю ${completed}/${photos.length}`);
      } catch (error) {
        failed += 1;
        console.error(`Не вдалося обробити фото ${photo.id}: ${error instanceof Error ? error.message : String(error)}`);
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
