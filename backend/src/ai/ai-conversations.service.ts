import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { pagination, pageResult } from '../knowledge/knowledge-db';
import { PrismaService } from '../prisma/prisma.service';
import { ConversationDto, ConversationListDto } from './ai.dto';
import { AiError } from './ai-errors';
import { GeminiService } from './gemini.service';
import { AiAttachmentsService } from './ai-attachments.service';
import { conversationSelect, lockConversation, ownedConversation } from './ai-conversation-db';

@Injectable()
export class AiConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gemini: GeminiService,
    private readonly attachments: AiAttachmentsService,
  ) {}

  async create(userId: string, dto: ConversationDto) {
    const model = await this.gemini.validateModel(dto.model);
    return this.prisma.client.aiConversation.create({
      data: { userId, title: dto.title, model },
      select: conversationSelect,
    });
  }

  async list(userId: string, query: ConversationListDto) {
    const q = query.q?.replace(/[\\%_]/g, '\\$&');
    const where: Prisma.AiConversationWhereInput = {
      userId,
      ...(q && {
        OR: [
          { title: { contains: q, mode: 'insensitive' } },
          { messages: { some: { status: 'completed', content: { contains: q, mode: 'insensitive' } } } },
        ],
      }),
    };
    const db = this.prisma.client;
    const [items, total] = await db.$transaction([
      db.aiConversation.findMany({
        where, select: conversationSelect, ...pagination(query),
        orderBy: [{ isPinned: 'desc' }, { updatedAt: 'desc' }, { id: 'desc' }],
      }),
      db.aiConversation.count({ where }),
    ], { isolationLevel: 'RepeatableRead' });
    return pageResult(items, total, query);
  }

  find(userId: string, id: string) {
    return ownedConversation(this.prisma.client, userId, id);
  }

  async update(userId: string, id: string, dto: ConversationDto) {
    await this.find(userId, id);
    if (dto.title === undefined && dto.model === undefined) throw new AiError('AI_INVALID_REQUEST');
    const model = dto.model === undefined ? undefined : await this.gemini.validateModel(dto.model);
    return this.change(userId, id, { title: dto.title, model });
  }

  pin(userId: string, id: string, isPinned: boolean) {
    return this.change(userId, id, { isPinned });
  }

  private change(userId: string, id: string, data: Prisma.AiConversationUpdateInput) {
    return this.prisma.client.$transaction(async (tx) => {
      await lockConversation(tx, userId, id);
      return tx.aiConversation.update({ where: { id, userId }, data, select: conversationSelect });
    });
  }

  async delete(userId: string, id: string) {
    const registry = await this.attachments.hasRegistry();
    await this.prisma.client.$transaction(async (tx) => {
      await lockConversation(tx, userId, id);
      const files = await tx.aiAttachment.findMany({
        where: { message: { conversationId: id, conversation: { userId } } },
      });
      if (registry) await this.attachments.queueDeletion(tx, userId, id, files);
      else if (files.length) throw new AiError('AI_ATTACHMENTS_EXIST');
      await tx.aiConversation.delete({ where: { id, userId } });
    });
    if (registry) await this.attachments.cleanup(userId, id).catch(() => undefined);
    return { id };
  }
}
