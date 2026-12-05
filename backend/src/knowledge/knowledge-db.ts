import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import type { PageDto } from './dto/knowledge.dto';

export type AuthenticatedRequest = { user: { id: string } };

export const folderFields = {
  id: true, parentId: true, name: true, description: true, color: true, sortOrder: true, createdAt: true, updatedAt: true,
  _count: { select: { children: true, documents: true } },
} satisfies Prisma.KnowledgeFolderSelect;

export const documentFields = {
  id: true, folderId: true, title: true, isFavorite: true, sortOrder: true, lastViewedAt: true, createdAt: true, updatedAt: true,
} satisfies Prisma.KnowledgeDocumentSelect;

export const documentDetailFields = { ...documentFields, content: true } satisfies Prisma.KnowledgeDocumentSelect;
export const siblingOrder = [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] as const;

export function pagination(query: PageDto) {
  return { skip: (query.page - 1) * query.limit, take: query.limit };
}

export function pageResult<T>(items: T[], total: number, { page, limit }: PageDto) {
  return { items, total, page, limit };
}

export async function ownedFolder(db: Prisma.TransactionClient, userId: string, id: string) {
  const folder = await db.knowledgeFolder.findUnique({ where: { id, userId }, select: folderFields });
  if (!folder) throw new NotFoundException('Không tìm thấy thư mục.');
  return folder;
}

export async function knowledgeWrite<T>(prisma: PrismaService, userId: string, action: (tx: Prisma.TransactionClient) => Promise<T>) {
  try {
    return await prisma.client.$transaction(async (tx) => {
      // Serialize mutations for an owner across all serverless instances.
      const owner = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM users WHERE id = ${userId}::uuid FOR NO KEY UPDATE`;
      if (!owner.length) throw new NotFoundException('Không tìm thấy tài khoản.');
      return action(tx);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2003', 'P2034', 'P2028'].includes(error.code)) {
      throw new ConflictException('Dữ liệu vừa thay đổi hoặc đang bận. Hãy tải lại và thử lại.');
    }
    throw error;
  }
}

export async function reorderSiblings(
  tx: Prisma.TransactionClient, userId: string, scopeId: string | null, ids: string[], entity: 'folder' | 'document',
) {
  if (scopeId) await ownedFolder(tx, userId, scopeId);
  const siblings = entity === 'folder'
    ? await tx.knowledgeFolder.findMany({ where: { userId, parentId: scopeId }, select: { id: true }, orderBy: [...siblingOrder] })
    : await tx.knowledgeDocument.findMany({ where: { userId, folderId: scopeId }, select: { id: true }, orderBy: [...siblingOrder] });
  const requested = new Set(ids);
  const owned = new Set(siblings.map(({ id }) => id));
  if (ids.some((id) => !owned.has(id))) throw new NotFoundException('Không tìm thấy mục trong thư mục đã chọn.');

  let next = 0;
  const ordered = siblings.map(({ id }) => requested.has(id) ? ids[next++] : id);
  const table = entity === 'folder' ? Prisma.sql`knowledge_folders` : Prisma.sql`knowledge_documents`;
  const scope = entity === 'folder' ? Prisma.sql`parent_id` : Prisma.sql`folder_id`;
  await tx.$executeRaw`
    UPDATE ${table} AS item SET sort_order = ranks.position::integer - 1
    FROM unnest(string_to_array(${ordered.join(',')}, ',')::uuid[]) WITH ORDINALITY AS ranks(id, position)
    WHERE item.id = ranks.id AND item.user_id = ${userId}::uuid AND item.${scope} IS NOT DISTINCT FROM ${scopeId}::uuid
      AND item.sort_order <> ranks.position::integer - 1
  `;
  return ordered.flatMap((id, sortOrder) => requested.has(id) ? [{ id, sortOrder }] : []);
}
