import {
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ImageStoreService } from './services/image-store.service';
import { FileInterceptor } from '@nestjs/platform-express';

@Controller('image-store')
export class ImageStoreController {
  constructor(private readonly imageStoreService: ImageStoreService) {}

  @Post()
  @UseInterceptors(FileInterceptor('image'))
  async uploadImage(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new Error('No file uploaded');
    }

    const result = await this.imageStoreService.processImage(file);
    return { message: 'Image uploaded successfully', data: result };
  }
}
