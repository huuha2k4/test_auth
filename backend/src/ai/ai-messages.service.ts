import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { AiAttachment, AiMessage, Prisma } from '../generated/prisma/client';
import type { PageDto } from '../knowledge/dto/knowledge.dto';
import { pagination, pageResult } from '../knowledge/knowledge-db';
import { PrismaService } from '../prisma/prisma.service';
import { defaultTitle, lockConversation, ownedConversation } from './ai-conversation-db';
import { AiAttachmentsService, attachmentOrder, messageAttachments, publicAttachment, UploadClaimConflict } from './ai-attachments.service';
import type { SendMessageDto } from './ai.dto';
import { AiError, storedAiError } from './ai-errors';
import { GeminiService } from './gemini.service';
import type { HistoryTurn } from './gemini.service';

const leaseMs = 65_000;
const duplicateMs = 10_000;
const retryCooldownMs = 5000;
const maxRetries = 3;
const attemptsPerMinute = 15;
const parallelPerUser = 4;
const historyRows = 100;
const cutoff = (now: Date, age: number) => new Date(now.getTime() - age);

type MessageWithImages = AiMessage & { attachments: AiAttachment[] };
type Turn = { userMessage: MessageWithImages; assistantMessage: AiMessage; replay?: boolean };

function publicMessage(message: AiMessage & { attachments?: AiAttachment[] }) {
  return {
    ...message,
    sequenceNo: message.sequenceNo.toString(),
    errorCode: message.status === 'failed' ? message.errorCode?.split(':')[0] ?? null : null,
    attachments: message.attachments?.map(publicAttachment) ?? [],
  };
}

function sameAttachments(message: MessageWithImages, ids: string[]) {
  return message.attachments.length === ids.length && message.attachments.every((file, index) => file.id === ids[index]);
}

// Keep retry counts with the attempt marker so the existing schema can enforce a durable cap.
function retryCount(errorCode: string | null) {
  return Number(errorCode?.match(/:([1-3])$/)?.[1] ?? 0);
}

function attemptCode(code: string, count: number) {
  return count ? `${code}:${count}` : code;
}

function turnResult(conversationId: string, turn: Turn) {
  return {
    conversationId,
    userMessage: publicMessage(turn.userMessage),
    assistantMessage: publicMessage(turn.assistantMessage),
  };
}

// Use the existing message primary key as a persistent, conversation-scoped idempotency key.
function messageId(userId: string, conversationId: string, key: string) {
  const bytes = createHash('sha256').update(`hahome:ai:${userId}:${conversationId.toLowerCase()}:${key.toLowerCase()}`).digest();
  bytes[6] = (bytes[6] & 15) | 128;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function ownerScope(userId: string, conversationId: string) {
  return { conversationId, conversation: { userId } };
}

async function expirePending(tx: Prisma.TransactionClient, userId: string, id: string, now: Date) {
  const stale = await tx.aiMessage.findMany({
    where: { ...ownerScope(userId, id), role: 'model', status: 'pending', createdAt: { lte: cutoff(now, leaseMs) } },
    select: { id: true, errorCode: true },
  });
  for (const reply of stale) {
    await tx.aiMessage.update({ where: { id: reply.id }, data: {
      status: 'failed', errorCode: attemptCode('AI_TURN_EXPIRED', retryCount(reply.errorCode)),
    } });
  }
}

@Injectable()
export class AiMessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gemini: GeminiService,
    private readonly attachments: AiAttachmentsService,
  ) {}

  async list(userId: string, id: string, query: PageDto) {
    const db = this.prisma.client;
    await ownedConversation(db, userId, id);
    const where = ownerScope(userId, id);
    const [{ now }] = await db.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
    const stale = await db.aiMessage.findFirst({
      where: { ...where, role: 'model', status: 'pending', createdAt: { lte: cutoff(now, leaseMs) } },
      select: { id: true },
    });
    if (stale) {
      await db.$transaction(async (tx) => {
        const now = await lockConversation(tx, userId, id);
        await expirePending(tx, userId, id, now);
      });
    }
    const [conversation, items, total] = await db.$transaction([
      db.aiConversation.findUnique({ where: { id, userId }, select: { id: true } }),
      db.aiMessage.findMany({ where, ...pagination(query), orderBy: { sequenceNo: 'desc' }, include: messageAttachments }),
      db.aiMessage.count({ where }),
    ], { isolationLevel: 'RepeatableRead' });
    if (!conversation) throw new AiError('AI_NOT_FOUND');
    return pageResult(items.map(publicMessage), total, query);
  }

  private async reserve<T>(userId: string, id: string, action: (tx: Prisma.TransactionClient, now: Date) => Promise<T>) {
    const result = await this.prisma.client.$transaction(async (tx) => {
      // Lock order is account admission, then conversation. Neither lock spans a Gemini call.
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${userId}, 158924645))`;
      const now = await lockConversation(tx, userId, id);
      await expirePending(tx, userId, id, now);
      try {
        return await action(tx, now);
      } catch (error) {
        // Admission errors occur before writing a turn. Commit any stale-attempt recovery.
        if (error instanceof AiError) return error;
        throw error;
      }
    });
    if (result instanceof AiError) throw result;
    return result;
  }

  private async checkAdmission(tx: Prisma.TransactionClient, userId: string, id: string, now: Date) {
    const active = await tx.aiMessage.findFirst({
      where: { ...ownerScope(userId, id), role: 'model', status: 'pending' }, select: { id: true },
    });
    if (active) throw new AiError('AI_TURN_IN_PROGRESS', { conversationId: id, messageId: active.id });
    const attempts = { conversation: { userId }, role: 'model' };
    const recent = await tx.aiMessage.count({ where: { ...attempts, createdAt: { gt: cutoff(now, 60_000) } } });
    const pending = await tx.aiMessage.count({
      where: { ...attempts, status: 'pending', createdAt: { gt: cutoff(now, leaseMs) } },
    });
    if (recent >= attemptsPerMinute || pending >= parallelPerUser) throw new AiError('AI_RATE_LIMIT');
  }

  async send(userId: string, id: string, dto: SendMessageDto, key?: string) {
    if (key !== undefined && !isUUID(key, '4')) throw new AiError('AI_INVALID_REQUEST');
    const content = dto.content?.trim() ? dto.content : '';
    const uploadIds = dto.attachments?.map(({ uploadId }) => uploadId.toLowerCase()) ?? [];
    if (!content && !uploadIds.length) throw new AiError('AI_INVALID_REQUEST');
    if (uploadIds.length) await ownedConversation(this.prisma.client, userId, id);
    const requestId = key ? messageId(userId, id, key) : undefined;
    const scope = ownerScope(userId, id);
    const replay = requestId && uploadIds.length ? await this.prisma.client.aiMessage.findFirst({
      where: { ...scope, id: requestId, role: 'user' }, include: messageAttachments,
    }) : null;
    if (replay && (replay.content !== content || !sameAttachments(replay, uploadIds))) {
      throw new AiError('AI_IDEMPOTENCY_CONFLICT');
    }
    const { rows, verified } = uploadIds.length && !replay
      ? await this.attachments.verifyNew(userId, id, uploadIds)
      : { rows: [], verified: new Map<string, Buffer>() };
    const turn = await this.reserve(userId, id, async (tx, now): Promise<Turn> => {
      const conversation = await ownedConversation(tx, userId, id);
      const lastUser = await tx.aiMessage.findFirst({
        where: { ...scope, role: 'user' }, orderBy: { sequenceNo: 'desc' }, include: messageAttachments,
      });
      const previous = requestId
        ? await tx.aiMessage.findFirst({ where: { ...scope, id: requestId, role: 'user' }, include: messageAttachments })
        : lastUser?.content === content && lastUser.createdAt > cutoff(now, duplicateMs) && sameAttachments(lastUser, uploadIds)
          ? lastUser : null;
      if (previous) {
        if (previous.content !== content || !sameAttachments(previous, uploadIds)) throw new AiError('AI_IDEMPOTENCY_CONFLICT');
        const reply = await tx.aiMessage.findFirst({
          where: { ...scope, sequenceNo: { gt: previous.sequenceNo } }, orderBy: { sequenceNo: 'asc' },
        });
        if (reply?.role !== 'model') throw new AiError('AI_RETRY_NOT_AVAILABLE');
        return { userMessage: previous, assistantMessage: reply, replay: true };
      }
      const model = this.gemini.allowedModel(conversation.model);
      if (uploadIds.length) this.gemini.requireImageModel(model);
      await this.checkAdmission(tx, userId, id, now);
      await this.attachments.claim(tx, userId, id, now, rows);
      if (!lastUser && conversation.title === defaultTitle) {
        const title = Array.from((content.trim() || 'Phân tích ảnh').replace(/\s+/gu, ' ')).slice(0, 100).join('');
        await tx.aiConversation.update({ where: { id, userId }, data: { title } });
      }
      const byId = new Map(rows.map((row) => [row.id, row]));
      const userMessage = await tx.aiMessage.create({
        data: {
          id: requestId, conversationId: id, role: 'user', content, createdAt: now,
          attachments: { create: uploadIds.map((uploadId, index) => {
            const row = byId.get(uploadId)!;
            return {
              id: row.id, objectKey: row.objectKey, fileName: row.fileName, mimeType: row.mimeType,
              fileSize: BigInt(row.fileSize), createdAt: new Date(now.getTime() + index),
            };
          }) },
        },
        include: messageAttachments,
      });
      const assistantMessage = await tx.aiMessage.create({
        data: { conversationId: id, role: 'model', model, status: 'pending', createdAt: now },
      });
      return { userMessage, assistantMessage };
    }).catch((error) => {
      if (error instanceof UploadClaimConflict) throw new AiError('AI_ATTACHMENT_USED');
      throw error;
    });
    return this.answer(userId, id, turn, verified);
  }

  async retry(userId: string, id: string, retryId: string) {
    const turn = await this.reserve(userId, id, async (tx, now): Promise<Turn> => {
      const scope = ownerScope(userId, id);
      const reply = await tx.aiMessage.findFirst({ where: { ...scope, id: retryId, role: 'model' } });
      if (!reply) throw new AiError('AI_NOT_FOUND');
      const userMessage = await tx.aiMessage.findFirst({
        where: { ...scope, sequenceNo: { lt: reply.sequenceNo } }, orderBy: { sequenceNo: 'desc' }, include: messageAttachments,
      });
      if (userMessage?.role !== 'user' || userMessage.status !== 'completed') throw new AiError('AI_RETRY_NOT_AVAILABLE');
      if (reply.status !== 'failed') return { userMessage, assistantMessage: reply, replay: true };
      const retries = retryCount(reply.errorCode);
      if (retries >= maxRetries) throw new AiError('AI_RETRY_NOT_AVAILABLE');
      if (reply.createdAt > cutoff(now, retryCooldownMs)) throw new AiError('AI_RATE_LIMIT');
      const conversation = await ownedConversation(tx, userId, id);
      const model = this.gemini.allowedModel(conversation.model);
      if (userMessage.attachments.length) this.gemini.requireImageModel(model);
      await this.checkAdmission(tx, userId, id, now);
      const assistantMessage = await tx.aiMessage.update({
        where: { id: reply.id },
        data: { model, createdAt: now, status: 'pending', content: '', errorCode: attemptCode('AI_RETRY_PENDING', retries + 1),
          inputTokens: null, outputTokens: null, responseTimeMs: null },
      });
      return { userMessage, assistantMessage };
    });
    return this.answer(userId, id, turn);
  }

  private async history(userId: string, id: string, before: bigint) {
    const rows = await this.prisma.client.aiMessage.findMany({
      where: { ...ownerScope(userId, id), sequenceNo: { lt: before } },
      orderBy: { sequenceNo: 'desc' }, take: historyRows, select: {
        role: true, status: true, content: true, attachments: {
          orderBy: attachmentOrder, select: { id: true, objectKey: true, mimeType: true, fileSize: true },
        },
      },
    });
    const turns: HistoryTurn[] = [];
    let answer: string | undefined;
    for (const row of rows) {
      if (row.role === 'model') {
        answer = row.status === 'completed' && row.content ? row.content : undefined;
      } else {
        if (row.status === 'completed' && answer !== undefined) turns.push({ question: row.content, answer, images: row.attachments });
        answer = undefined;
      }
    }
    return turns;
  }

  private finish(userId: string, id: string, reply: AiMessage, data: Prisma.AiMessageUpdateManyMutationInput) {
    return this.prisma.client.$transaction(async (tx) => {
      const now = await lockConversation(tx, userId, id);
      const where = { ...ownerScope(userId, id), id: reply.id, createdAt: reply.createdAt };
      const current = await tx.aiMessage.findFirst({ where });
      if (!current) throw new AiError('AI_TURN_EXPIRED');
      if (current.status !== 'pending') return current;
      if (current.createdAt <= cutoff(now, leaseMs)) {
        return tx.aiMessage.update({ where: { id: reply.id }, data: {
          status: 'failed', errorCode: attemptCode('AI_TURN_EXPIRED', retryCount(current.errorCode)),
        } });
      }
      return tx.aiMessage.update({ where: { id: reply.id }, data });
    });
  }

  private async answer(userId: string, id: string, turn: Turn, verified?: Map<string, Buffer>) {
    const refs = { conversationId: id, messageId: turn.assistantMessage.id, userMessageId: turn.userMessage.id };
    if (!turn.replay) {
      let history: HistoryTurn[];
      try {
        history = await this.history(userId, id, turn.userMessage.sequenceNo);
      } catch {
        return this.fail(userId, id, turn, refs, new AiError('AI_DATABASE'));
      }
      let result: Awaited<ReturnType<GeminiService['generate']>>;
      try {
        const current = turn.userMessage.attachments;
        const media = current.length || history.some((entry) => entry.images.length) ? {
          current,
          load: async (image: HistoryTurn['images'][number], signal: AbortSignal) =>
            verified?.get(image.id) ?? this.attachments.readImage(userId, id, image, signal),
        } : undefined;
        result = await this.gemini.generate(turn.assistantMessage.model!, turn.userMessage.content, history, media);
      } catch (error) {
        return this.fail(userId, id, turn, refs, error instanceof AiError ? error : new AiError('AI_GEMINI_UNAVAILABLE'));
      }
      try {
        turn.assistantMessage = await this.finish(userId, id, turn.assistantMessage, {
          ...result, status: 'completed', errorCode: null,
        });
      } catch (error) {
        if (error instanceof AiError) throw new AiError(error.aiCode, refs);
        return this.fail(userId, id, turn, refs, new AiError('AI_DATABASE'));
      }
    }
    return this.resolved(id, turn, refs);
  }

  private resolved(id: string, turn: Turn, refs: Record<string, string>) {
    if (turn.assistantMessage.status === 'completed') return turnResult(id, turn);
    if (turn.assistantMessage.status === 'pending') throw new AiError('AI_TURN_IN_PROGRESS', refs);
    throw storedAiError(turn.assistantMessage.errorCode?.split(':')[0] ?? null, refs);
  }

  private async fail(userId: string, id: string, turn: Turn, refs: Record<string, string>, failure: AiError) {
    try {
      turn.assistantMessage = await this.finish(userId, id, turn.assistantMessage, {
        status: 'failed', errorCode: attemptCode(failure.aiCode, retryCount(turn.assistantMessage.errorCode)),
      });
    } catch (error) {
      throw new AiError(error instanceof AiError ? error.aiCode : 'AI_DATABASE', refs);
    }
    return this.resolved(id, turn, refs);
  }
}
