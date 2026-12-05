import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateDocumentDto, DocumentListDto, PageDto, ReorderDocumentsDto, UpdateDocumentDto } from './dto/knowledge.dto';
import { documentDetailFields, documentFields, knowledgeWrite, ownedFolder, pageResult, pagination, reorderSiblings, siblingOrder } from './knowledge-db';
import { prepareContent } from './tiptap';

type Document = Prisma.KnowledgeDocumentGetPayload<{ select: typeof documentDetailFields }>;

export const recentOrder = [{ lastViewedAt: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }] satisfies Prisma.KnowledgeDocumentOrderByWithRelationInput[];

function authorshipVersion({ title, content }: Document) {
  // Metadata and trigger timestamps can change independently of an editor's version.
  return createHash('sha256').update(JSON.stringify([title, content])).digest('hex');
}

function savedDocument({ content, ...summary }: Document) {
  return { ...summary, version: authorshipVersion({ ...summary, content }) };
}

async function findDocument(db: Prisma.TransactionClient, userId: string, id: string) {
  const document = await db.knowledgeDocument.findUnique({ where: { id, userId }, select: documentDetailFields });
  if (!document) throw new NotFoundException('Không tìm thấy tài liệu.');
  return document;
}

async function documentSummary(db: Prisma.TransactionClient, userId: string, id: string) {
  const document = await db.knowledgeDocument.findUnique({ where: { id, userId }, select: documentFields });
  if (!document) throw new NotFoundException('Không tìm thấy tài liệu.');
  return document;
}

@Injectable()
export class DocumentsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, query: DocumentListDto) {
    const folderId = query.folderId === 'root' ? null : query.folderId;
    if (folderId) await ownedFolder(this.prisma.client, userId, folderId);
    return this.page(userId, query, { folderId }, [...siblingOrder]);
  }

  favorites(userId: string, query: PageDto) {
    return this.page(userId, query, { isFavorite: true }, [{ updatedAt: 'desc' }, { id: 'asc' }]);
  }

  recent(userId: string, query: PageDto) {
    return this.page(userId, query, { lastViewedAt: { not: null } }, recentOrder);
  }

  async find(userId: string, id: string) {
    const document = await findDocument(this.prisma.client, userId, id);
    return { ...document, version: authorshipVersion(document) };
  }

  create(userId: string, dto: CreateDocumentDto) {
    const prepared = prepareContent(dto.content);
    const folderId = dto.folderId ?? null;
    return knowledgeWrite(this.prisma, userId, async (tx) => {
      if (folderId) await ownedFolder(tx, userId, folderId);
      return savedDocument(await tx.knowledgeDocument.create({
        data: { userId, folderId, title: dto.title, ...prepared, sortOrder: await this.nextOrder(tx, userId, folderId) },
        select: documentDetailFields,
      }));
    });
  }

  update(userId: string, id: string, dto: UpdateDocumentDto) {
    if (dto.title === undefined && dto.content === undefined) throw new BadRequestException('Không có nội dung cần cập nhật.');
    const prepared = dto.content === undefined ? undefined : prepareContent(dto.content);
    return knowledgeWrite(this.prisma, userId, async (tx) => {
      const previous = await findDocument(tx, userId, id);
      if (authorshipVersion(previous) !== dto.version) {
        throw new ConflictException('Tài liệu đã được chỉnh sửa. Hãy mở lại phiên bản mới trước khi lưu.');
      }
      return savedDocument(await tx.knowledgeDocument.update({ where: { id, userId }, data: { title: dto.title, ...prepared }, select: documentDetailFields }));
    });
  }

  move(userId: string, id: string, folderId: string | null) {
    return knowledgeWrite(this.prisma, userId, async (tx) => {
      const previous = await documentSummary(tx, userId, id);
      if (previous.folderId === folderId) return previous;
      if (folderId) await ownedFolder(tx, userId, folderId);
      const sortOrder = await this.nextOrder(tx, userId, folderId);
      return tx.knowledgeDocument.update({ where: { id, userId }, data: { folderId, sortOrder }, select: documentFields });
    });
  }

  duplicate(userId: string, id: string) {
    return knowledgeWrite(this.prisma, userId, async (tx) => {
      const source = await findDocument(tx, userId, id);
      const suffix = ' (Bản sao)';
      const title = `${Array.from(source.title).slice(0, 255 - suffix.length).join('').trimEnd()}${suffix}`;
      return savedDocument(await tx.knowledgeDocument.create({
        data: { userId, folderId: source.folderId, title, ...prepareContent(source.content), sortOrder: await this.nextOrder(tx, userId, source.folderId) },
        select: documentDetailFields,
      }));
    });
  }

  favorite(userId: string, id: string, isFavorite: boolean) {
    return knowledgeWrite(this.prisma, userId, async (tx) => {
      const previous = await documentSummary(tx, userId, id);
      if (previous.isFavorite === isFavorite) return previous;
      return tx.knowledgeDocument.update({ where: { id, userId }, data: { isFavorite }, select: documentFields });
    });
  }

  viewed(userId: string, id: string) {
    return knowledgeWrite(this.prisma, userId, async (tx) => {
      await documentSummary(tx, userId, id);
      return tx.knowledgeDocument.update({ where: { id, userId }, data: { lastViewedAt: new Date() }, select: documentFields });
    });
  }

  reorder(userId: string, dto: ReorderDocumentsDto) {
    return knowledgeWrite(this.prisma, userId, (tx) => reorderSiblings(tx, userId, dto.folderId, dto.ids, 'document'));
  }

  remove(userId: string, id: string) {
    return knowledgeWrite(this.prisma, userId, async (tx) => {
      await documentSummary(tx, userId, id);
      await tx.knowledgeDocument.delete({ where: { id, userId }, select: { id: true } });
      return { id };
    });
  }

  private async page(userId: string, query: PageDto, filters: Prisma.KnowledgeDocumentWhereInput, orderBy: Prisma.KnowledgeDocumentOrderByWithRelationInput[]) {
    const db = this.prisma.client;
    const where = { ...filters, userId };
    const [items, total] = await db.$transaction([
      db.knowledgeDocument.findMany({ where, ...pagination(query), select: documentFields, orderBy }),
      db.knowledgeDocument.count({ where }),
    ], { isolationLevel: 'RepeatableRead' });
    return pageResult(items, total, query);
  }

  private async nextOrder(tx: Prisma.TransactionClient, userId: string, folderId: string | null) {
    const { _max } = await tx.knowledgeDocument.aggregate({ where: { userId, folderId }, _max: { sortOrder: true } });
    return (_max.sortOrder ?? -1) + 1;
  }
}
