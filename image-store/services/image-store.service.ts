import { Injectable } from '@nestjs/common';
import { BotService } from 'src/bot/services/bot.service';

@Injectable()
export class ImageStoreService {
  constructor(private readonly botService: BotService) {}

  async processImage(file: Express.Multer.File): Promise<string> {
    const fileId = await this.botService.uploadImageToStore(file.buffer);
    const fileUrl = await this.botService.getFileLink(fileId);
    return fileUrl;
  }
}
