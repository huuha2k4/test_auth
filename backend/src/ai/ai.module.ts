import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { StorageModule } from '../storage/storage.module';
import { AiAttachmentsService } from './ai-attachments.service';
import { AiAttachmentsController, AiConversationsController, AiModelsController } from './ai.controller';
import { AiConversationsService } from './ai-conversations.service';
import { AiMessagesService } from './ai-messages.service';
import { GeminiService } from './gemini.service';

@Module({
  imports: [PrismaModule, StorageModule],
  controllers: [AiConversationsController, AiModelsController, AiAttachmentsController],
  providers: [AiConversationsService, AiMessagesService, GeminiService, AiAttachmentsService],
})
export class AiModule {}
