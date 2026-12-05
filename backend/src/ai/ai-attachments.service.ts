import { ConflictException, Injectable, PayloadTooLargeException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { rasterImageType, rasterImageTypes, type RasterImageType } from '../common/image-content';
import type { AiAttachment, AiImageUpload, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { lockConversation, ownedConversation } from './ai-conversation-db';
import { AiError } from './ai-errors';
import { hardImageBytes, imageLimits } from './ai-image-settings';
import type { PrepareImageDto } from './ai.dto';
import { GeminiService } from './gemini.service';

const uploadSeconds = 300;
const downloadSeconds = 120;
const cleanupGraceMs = 10 * 60_000;
const maxPendingUploads = 24;
const cleanupBatch = 12;
const imageExtension: Record<RasterImageType, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
};
const objectSuffix = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:jpg|jpeg|png|webp)$/;

function objectPrefix(userId: string, id: string) {
  return `ai/${userId.toLowerCase()}/${id.toLowerCase()}/`;
}

function ownsObject(userId: string, id: string, key: string) {
  const prefix = objectPrefix(userId, id);
  return key.startsWith(prefix) && objectSuffix.test(key.slice(prefix.length));
}

export const attachmentOrder = [{ createdAt: 'asc' }, { id: 'asc' }] satisfies Prisma.AiAttachmentOrderByWithRelationInput[];
export const messageAttachments = { attachments: { orderBy: attachmentOrder } } satisfies Prisma.AiMessageInclude;
export type AttachmentImage = Pick<AiAttachment, 'id' | 'objectKey' | 'mimeType' | 'fileSize'>;

export function publicAttachment({ id, fileName, mimeType, fileSize, createdAt }: AiAttachment) {
  return { id, fileName, mimeType, fileSize: fileSize.toString(), createdAt };
}

export class UploadClaimConflict extends Error {}

@Injectable()
export class AiAttachmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly gemini: GeminiService,
  ) {}

  async hasRegistry() {
    const [row] = await this.prisma.client.$queryRaw<{ available: boolean }[]>`
      SELECT to_regclass('public.ai_image_uploads') IS NOT NULL AS available
    `;
    return row.available;
  }

  private async requireRegistry() {
    if (!(await this.hasRegistry())) throw new AiError('AI_IMAGE_CONFIG');
  }

  async prepare(userId: string, id: string, dto: PrepareImageDto) {
    const limits = imageLimits();
    if (dto.fileSize > Math.min(limits.fileBytes, limits.messageBytes)) throw new AiError('AI_ATTACHMENT_LIMIT');
    await ownedConversation(this.prisma.client, userId, id);
    await this.requireRegistry();
    const upload = await this.prisma.client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${userId}, 158924645))`;
      const now = await lockConversation(tx, userId, id);
      const conversation = await ownedConversation(tx, userId, id);
      this.gemini.requireImageModel(conversation.model);
      const pending = await tx.aiImageUpload.count({ where: { userId, state: 'pending', expiresAt: { gt: now } } });
      if (pending >= maxPendingUploads) throw new AiError('AI_RATE_LIMIT');
      const uploadId = randomUUID();
      const expiresAt = new Date(now.getTime() + uploadSeconds * 1000);
      return tx.aiImageUpload.create({ data: {
        ...dto,
        id: uploadId,
        userId,
        conversationId: id,
        objectKey: `${objectPrefix(userId, id)}${uploadId}.${imageExtension[dto.mimeType]}`,
        expiresAt,
        cleanupAfter: new Date(expiresAt.getTime() + cleanupGraceMs),
      } });
    });
    const uploadUrl = await this.storage.presignUpload(upload.objectKey, dto.mimeType, dto.fileSize, uploadSeconds, true)
      .catch(() => { throw new AiError('AI_STORAGE_UNAVAILABLE'); });
    return {
      uploadId: upload.id, uploadUrl, expiresAt: upload.expiresAt, method: 'PUT',
      headers: { 'Content-Type': dto.mimeType, 'If-None-Match': '*' },
    };
  }

  async verifyNew(userId: string, id: string, uploadIds: string[]) {
    await this.requireRegistry();
    const limits = imageLimits();
    if (uploadIds.length > limits.count) throw new AiError('AI_ATTACHMENT_LIMIT');
    const rows = await this.prisma.client.aiImageUpload.findMany({
      where: { userId, conversationId: id, id: { in: uploadIds } },
    });
    if (rows.length !== uploadIds.length || rows.some((row) => !ownsObject(userId, id, row.objectKey))) {
      throw new AiError('AI_ATTACHMENT_NOT_FOUND');
    }
    // Attached IDs may be an idempotent replay. The transaction verifies their original message.
    const pending = rows.filter((row) => row.state !== 'attached');
    if (pending.some((row) => row.state !== 'pending' || row.expiresAt.getTime() <= Date.now())) {
      throw new AiError('AI_ATTACHMENT_EXPIRED');
    }
    if (pending.some((row) => row.fileSize > limits.fileBytes) ||
        pending.reduce((sum, row) => sum + row.fileSize, 0) > limits.messageBytes) {
      throw new AiError('AI_ATTACHMENT_LIMIT');
    }
    const signal = AbortSignal.timeout(12_000);
    const verified = new Map<string, Buffer>();
    for (const row of pending) {
      const bytes = await this.readImage(userId, id, { ...row, fileSize: BigInt(row.fileSize) }, signal);
      if (signal.aborted) throw new AiError('AI_STORAGE_UNAVAILABLE');
      try {
        const image = sharp(bytes, { limitInputPixels: limits.pixels, failOn: 'warning' });
        const { width, height, pages } = await image.metadata();
        if (!width || !height || (pages ?? 1) !== 1) throw new AiError('AI_ATTACHMENT_INVALID');
        if (width > limits.side || height > limits.side || width * height > limits.pixels) {
          throw new AiError('AI_ATTACHMENT_LIMIT');
        }
        await image.stats();
      } catch (error) {
        if (error instanceof AiError) throw error;
        if (error instanceof Error && /pixel limit/i.test(error.message)) throw new AiError('AI_ATTACHMENT_LIMIT');
        throw new AiError('AI_ATTACHMENT_INVALID');
      }
      if (signal.aborted) throw new AiError('AI_STORAGE_UNAVAILABLE');
      verified.set(row.id, bytes);
    }
    return { rows, verified };
  }

  async claim(tx: Prisma.TransactionClient, userId: string, id: string, now: Date, rows: AiImageUpload[]) {
    if (!rows.length) return;
    if (rows.some((row) => row.state === 'attached')) throw new AiError('AI_ATTACHMENT_USED');
    const result = await tx.aiImageUpload.updateMany({
      where: { userId, conversationId: id, id: { in: rows.map(({ id }) => id) }, state: 'pending', expiresAt: { gt: now } },
      data: { state: 'attached' },
    });
    if (result.count !== rows.length) throw new UploadClaimConflict();
  }

  async readImage(userId: string, id: string, ref: AttachmentImage, signal: AbortSignal) {
    if (!ownsObject(userId, id, ref.objectKey)) throw new AiError('AI_ATTACHMENT_NOT_FOUND');
    const bytesExpected = Number(ref.fileSize);
    if (bytesExpected < 1 || bytesExpected > hardImageBytes) throw new AiError('AI_ATTACHMENT_LIMIT');
    try {
      const object = await this.storage.head(ref.objectKey, signal);
      if (!object) throw new AiError('AI_ATTACHMENT_NOT_FOUND');
      if (object.size !== undefined && object.size > bytesExpected) throw new AiError('AI_ATTACHMENT_LIMIT');
      if (!object.etag || object.size !== bytesExpected || object.contentType !== ref.mimeType) {
        throw new AiError('AI_ATTACHMENT_INVALID');
      }
      const bytes = await this.storage.download(ref.objectKey, bytesExpected, object.etag, signal);
      if (!bytes) throw new AiError('AI_ATTACHMENT_NOT_FOUND');
      if (bytes.length !== bytesExpected || rasterImageType(bytes) !== ref.mimeType) throw new AiError('AI_ATTACHMENT_INVALID');
      return bytes;
    } catch (error) {
      if (error instanceof AiError) throw error;
      if (error instanceof PayloadTooLargeException) throw new AiError('AI_ATTACHMENT_LIMIT');
      if (error instanceof ConflictException) throw new AiError('AI_ATTACHMENT_INVALID');
      throw new AiError('AI_STORAGE_UNAVAILABLE');
    }
  }

  async downloadUrl(userId: string, id: string, attachmentId: string) {
    const attachment = await this.prisma.client.aiAttachment.findFirst({
      where: { id: attachmentId, message: { role: 'user', conversationId: id, conversation: { userId } } },
    });
    if (!attachment || !ownsObject(userId, id, attachment.objectKey)) throw new AiError('AI_ATTACHMENT_NOT_FOUND');
    const object = await this.storage.head(attachment.objectKey, AbortSignal.timeout(4000))
      .catch(() => { throw new AiError('AI_STORAGE_UNAVAILABLE'); });
    if (!object) throw new AiError('AI_ATTACHMENT_NOT_FOUND');
    if (object.size !== Number(attachment.fileSize) || object.contentType !== attachment.mimeType) {
      throw new AiError('AI_ATTACHMENT_INVALID');
    }
    const downloadUrl = await this.storage.presignDownload(attachment.objectKey, downloadSeconds, attachment.mimeType)
      .catch(() => { throw new AiError('AI_STORAGE_UNAVAILABLE'); });
    return { attachment: publicAttachment(attachment), downloadUrl, expiresIn: downloadSeconds };
  }

  async cancel(userId: string, id: string, uploadId: string) {
    await ownedConversation(this.prisma.client, userId, id);
    await this.requireRegistry();
    return this.prisma.client.$transaction(async (tx) => {
      await lockConversation(tx, userId, id);
      const upload = await tx.aiImageUpload.findFirst({ where: { id: uploadId, userId, conversationId: id } });
      if (!upload) throw new AiError('AI_ATTACHMENT_NOT_FOUND');
      if (upload.state === 'attached') throw new AiError('AI_ATTACHMENT_USED');
      await tx.aiImageUpload.updateMany({ where: { id: uploadId, state: 'pending' }, data: { state: 'cleanup' } });
      return { uploadId, cleanupAfter: upload.cleanupAfter };
    });
  }

  async queueDeletion(tx: Prisma.TransactionClient, userId: string, id: string, files: AiAttachment[]) {
    if (files.some((file) => !ownsObject(userId, id, file.objectKey) ||
      !rasterImageTypes.some((type) => type === file.mimeType))) throw new AiError('AI_ATTACHMENTS_EXIST');
    const where = { userId, conversationId: id };
    await tx.aiImageUpload.updateMany({ where, data: { state: 'cleanup' } });
    if (!files.length) return;
    const tracked = await tx.aiImageUpload.findMany({
      where: { ...where, objectKey: { in: files.map(({ objectKey }) => objectKey) } },
      select: { objectKey: true },
    });
    const trackedKeys = new Set(tracked.map(({ objectKey }) => objectKey));
    const legacy = files.filter(({ objectKey }) => !trackedKeys.has(objectKey));
    const now = new Date();
    await tx.aiImageUpload.createMany({ data: legacy.map((file) => ({
      ...where, objectKey: file.objectKey, fileName: file.fileName, mimeType: file.mimeType,
      fileSize: Number(file.fileSize > BigInt(hardImageBytes) ? BigInt(hardImageBytes) : file.fileSize),
      state: 'cleanup', expiresAt: now, cleanupAfter: now,
    })) });
  }

  async cleanup(userId: string, conversationId?: string) {
    if (!conversationId) await this.requireRegistry();
    const db = this.prisma.client;
    const [clock] = await db.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
    const scope = { userId, conversationId };
    const due = await db.aiImageUpload.findMany({
      where: { ...scope, state: { in: ['pending', 'cleanup'] }, cleanupAfter: { lte: clock.now } },
      select: { id: true, conversationId: true, objectKey: true },
      orderBy: { cleanupAfter: 'asc' }, take: cleanupBatch,
    });
    const signal = AbortSignal.timeout(4500);
    let removed = 0;
    for (const row of due) {
      if (signal.aborted) break;
      if (!ownsObject(userId, row.conversationId, row.objectKey)) continue;
      const claimed = await db.aiImageUpload.updateMany({
        where: { ...scope, id: row.id, state: { in: ['pending', 'cleanup'] }, cleanupAfter: { lte: clock.now } },
        data: { state: 'cleanup' },
      });
      if (!claimed.count) continue;
      try {
        await this.storage.delete(row.objectKey, signal);
        const result = await db.aiImageUpload.deleteMany({ where: { ...scope, id: row.id, state: 'cleanup' } });
        removed += result.count;
      } catch {
        // Leave the committed cleanup record available to the next request.
      }
    }
    return { removed, remainingInBatch: due.length - removed };
  }
}
