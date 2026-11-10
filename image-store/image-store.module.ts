import { Module } from '@nestjs/common';
import { ImageStoreService } from './services/image-store.service';
import { ImageStoreController } from './image-store.controller';
import { BotModule } from 'src/bot/bot.module';

@Module({
  imports: [BotModule],
  controllers: [ImageStoreController],
  providers: [ImageStoreService],
})
export class ImageStoreModule {}
