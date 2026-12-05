import {
  Body, Controller, Delete, Get, Headers, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtGuard } from '../auth/guards/jwt.guard';
import { PageDto } from '../knowledge/dto/knowledge.dto';
import type { AuthenticatedRequest } from '../knowledge/knowledge-db';
import { ConversationDto, ConversationListDto, PinConversationDto, PrepareImageDto, SendMessageDto } from './ai.dto';
import { AiAttachmentsService } from './ai-attachments.service';
import { AiConversationsService } from './ai-conversations.service';
import { AiMessagesService } from './ai-messages.service';
import { GeminiService } from './gemini.service';

@ApiTags('Trợ lý AI')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('ai/conversations')
export class AiConversationsController {
  constructor(private readonly conversations: AiConversationsService, private readonly messages: AiMessagesService) {}

  @Post()
  create(@Req() req: AuthenticatedRequest, @Body() dto: ConversationDto) {
    return this.conversations.create(req.user.id, dto);
  }

  @Get()
  list(@Req() req: AuthenticatedRequest, @Query() query: ConversationListDto) {
    return this.conversations.list(req.user.id, query);
  }

  @Get(':id')
  find(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.conversations.find(req.user.id, id);
  }

  @Patch(':id')
  update(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConversationDto) {
    return this.conversations.update(req.user.id, id, dto);
  }

  @Patch(':id/pin')
  pin(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PinConversationDto) {
    return this.conversations.pin(req.user.id, id, dto.isPinned);
  }

  @Delete(':id')
  delete(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.conversations.delete(req.user.id, id);
  }

  @Get(':id/messages')
  listMessages(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query() query: PageDto) {
    return this.messages.list(req.user.id, id, query);
  }

  @Post(':id/messages')
  send(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto, @Headers('idempotency-key') key?: string) {
    return this.messages.send(req.user.id, id, dto, key);
  }

  @Post(':id/messages/:messageId/retry')
  @HttpCode(200)
  retry(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string) {
    return this.messages.retry(req.user.id, id, messageId);
  }
}

@ApiTags('Trợ lý AI · Ảnh')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('ai')
export class AiAttachmentsController {
  constructor(private readonly attachments: AiAttachmentsService) {}

  @Post('conversations/:id/uploads')
  prepare(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PrepareImageDto) {
    return this.attachments.prepare(req.user.id, id, dto);
  }

  @Delete('conversations/:id/uploads/:uploadId')
  cancel(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string,
    @Param('uploadId', ParseUUIDPipe) uploadId: string) {
    return this.attachments.cancel(req.user.id, id, uploadId);
  }

  @Get('conversations/:id/attachments/:attachmentId/download')
  download(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string) {
    return this.attachments.downloadUrl(req.user.id, id, attachmentId);
  }

  @Post('uploads/cleanup')
  @HttpCode(200)
  cleanup(@Req() req: AuthenticatedRequest) {
    return this.attachments.cleanup(req.user.id);
  }
}

@ApiTags('Trợ lý AI')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('ai/models')
export class AiModelsController {
  constructor(private readonly gemini: GeminiService) {}

  @Get()
  list() {
    return this.gemini.models();
  }
}
