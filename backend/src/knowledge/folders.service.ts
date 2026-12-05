import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateFolderDto, FolderListDto, PageDto, ReorderFoldersDto, UpdateFolderDto } from './dto/knowledge.dto';
import { documentFields, folderFields, knowledgeWrite, ownedFolder, pageResult, pagination, reorderSiblings, siblingOrder } from './knowledge-db';
import type { Prisma } from '../generated/prisma/client';

const MAX_FOLDER_DEPTH = 10;
type Folder = Prisma.KnowledgeFolderGetPayload<{ select: typeof folderFields }>;
type FolderTree = Folder & { children: FolderTree[] };
type FolderLink = Pick<Folder, 'id' | 'parentId'>;

function checkLocation(folders: FolderLink[], parentId: string | null, movingId?: string) {
  const links = new Map(folders.map((folder) => [folder.id, folder]));
  const visited = new Set<string>();
  let ancestor = parentId;
  while (ancestor !== null) {
    if (ancestor === movingId || visited.has(ancestor)) throw new ConflictException('Không thể tạo vòng lặp thư mục.');
    const folder = links.get(ancestor);
    if (!folder) throw new NotFoundException('Không tìm thấy thư mục cha.');
    visited.add(ancestor);
    ancestor = folder.parentId;
  }
  const children = new Map<string, string[]>();
  for (const folder of folders) {
    if (!folder.parentId) continue;
    const siblings = children.get(folder.parentId) ?? [];
    siblings.push(folder.id);
    children.set(folder.parentId, siblings);
  }
  const pending = [{ id: movingId, depth: visited.size + 1 }];
  while (pending.length) {
    const { id, depth } = pending.pop()!;
    if (depth > MAX_FOLDER_DEPTH) throw new ConflictException('Thư mục chỉ hỗ trợ tối đa 10 cấp.');
    if (id) for (const child of children.get(id) ?? []) pending.push({ id: child, depth: depth + 1 });
  }
}

@Injectable()
export class FoldersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, query: FolderListDto) {
    const db = this.prisma.client;
    const parentId = query.parentId === 'root' ? null : query.parentId;
    if (parentId) await ownedFolder(db, userId, parentId);
    const where = { userId, parentId };
    const [items, total] = await db.$transaction([
      db.knowledgeFolder.findMany({ where, ...pagination(query), select: folderFields, orderBy: [...siblingOrder] }),
      db.knowledgeFolder.count({ where }),
    ], { isolationLevel: 'RepeatableRead' });
    return pageResult(items, total, query);
  }

  async tree(userId: string) {
    const folders = await this.prisma.client.knowledgeFolder.findMany({ where: { userId }, select: folderFields, orderBy: [...siblingOrder] });
    const byId = new Map<string, FolderTree>(folders.map((folder) => [folder.id, { ...folder, children: [] }]));
    const roots: FolderTree[] = [];
    for (const folder of byId.values()) {
      if (folder.parentId === null) roots.push(folder);
      else byId.get(folder.parentId)?.children.push(folder);
    }
    return roots;
  }

  find(userId: string, id: string) {
    return ownedFolder(this.prisma.client, userId, id);
  }

  contents(userId: string, id: string, query: PageDto) {
    return this.prisma.client.$transaction(async (db) => {
      const folder = await ownedFolder(db, userId, id);
      const [folders, documents] = await Promise.all([
        db.knowledgeFolder.findMany({ where: { userId, parentId: id }, ...pagination(query), select: folderFields, orderBy: [...siblingOrder] }),
        db.knowledgeDocument.findMany({ where: { userId, folderId: id }, ...pagination(query), select: documentFields, orderBy: [...siblingOrder] }),
      ]);
      return { folder, folders: pageResult(folders, folder._count.children, query), documents: pageResult(documents, folder._count.documents, query) };
    }, { isolationLevel: 'RepeatableRead' });
  }

  create(userId: string, dto: CreateFolderDto) {
    return knowledgeWrite(this.prisma, userId, async (tx) => {
      const parentId = dto.parentId ?? null;
      if (parentId) checkLocation(await this.links(tx, userId), parentId);
      const { _max } = await tx.knowledgeFolder.aggregate({ where: { userId, parentId }, _max: { sortOrder: true } });
      return tx.knowledgeFolder.create({ data: { ...dto, parentId, userId, sortOrder: (_max.sortOrder ?? -1) + 1 }, select: folderFields });
    });
  }

  update(userId: string, id: string, dto: UpdateFolderDto) {
    if (dto.name === undefined && dto.description === undefined && dto.color === undefined) throw new BadRequestException('Không có thông tin thư mục cần cập nhật.');
    return knowledgeWrite(this.prisma, userId, async (tx) => {
      await ownedFolder(tx, userId, id);
      return tx.knowledgeFolder.update({ where: { id, userId }, data: { ...dto }, select: folderFields });
    });
  }

  move(userId: string, id: string, parentId: string | null) {
    return knowledgeWrite(this.prisma, userId, async (tx) => {
      const folder = await ownedFolder(tx, userId, id);
      if (folder.parentId === parentId) return folder;
      checkLocation(await this.links(tx, userId), parentId, folder.id);
      const { _max } = await tx.knowledgeFolder.aggregate({ where: { userId, parentId }, _max: { sortOrder: true } });
      return tx.knowledgeFolder.update({ where: { id, userId }, data: { parentId, sortOrder: (_max.sortOrder ?? -1) + 1 }, select: folderFields });
    });
  }

  reorder(userId: string, dto: ReorderFoldersDto) {
    return knowledgeWrite(this.prisma, userId, (tx) => reorderSiblings(tx, userId, dto.parentId, dto.ids, 'folder'));
  }

  remove(userId: string, id: string) {
    return knowledgeWrite(this.prisma, userId, async (tx) => {
      const { _count } = await ownedFolder(tx, userId, id);
      if (_count.children || _count.documents) throw new ConflictException('Chỉ có thể xóa thư mục rỗng.');
      await tx.knowledgeFolder.delete({ where: { id, userId }, select: { id: true } });
      return { id };
    });
  }

  private links(tx: Prisma.TransactionClient, userId: string) {
    return tx.knowledgeFolder.findMany({ where: { userId }, select: { id: true, parentId: true } });
  }
}
