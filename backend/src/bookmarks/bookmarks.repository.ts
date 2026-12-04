import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { QueryBookmarkDto } from './dto/query-bookmark.dto';

const sortBy: Prisma.BookmarkOrderByWithRelationInput[] = [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }];
const fields = {
  id: true, name: true, url: true, category: true, description: true, iconUrl: true,
  isFavorite: true, sortOrder: true, createdAt: true, updatedAt: true,
} satisfies Prisma.BookmarkSelect;

type BookmarkInput = Pick<Prisma.BookmarkUncheckedCreateInput, 'name' | 'url' | 'description' | 'iconUrl'>;

@Injectable()
export class BookmarksRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string, query: QueryBookmarkDto) {
    const contains = query.q?.replace(/[\\%_]/g, '\\$&');
    return this.prisma.client.bookmark.findMany({
      where: {
        userId, category: query.category, isFavorite: query.favorite,
        OR: contains ? [
          { name: { contains, mode: 'insensitive' } },
          { url: { contains, mode: 'insensitive' } },
          { description: { contains, mode: 'insensitive' } },
        ] : undefined,
      },
      orderBy: sortBy,
      select: fields,
    });
  }

  find(userId: string, id: string) {
    return this.prisma.client.bookmark.findUnique({ where: { id, userId }, select: fields });
  }

  private withOwnerLock<T>(userId: string, action: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.prisma.client.$transaction(async (tx) => {
      // Serialize operations that change category membership or order for one account.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      return action(tx);
    }, { maxWait: 5000, timeout: 10_000 });
  }

  private async nextOrder(tx: Prisma.TransactionClient, userId: string, category: string) {
    const { _max } = await tx.bookmark.aggregate({ where: { userId, category }, _max: { sortOrder: true } });
    return (_max.sortOrder ?? -1) + 1;
  }

  create(userId: string, category: string, data: BookmarkInput) {
    return this.withOwnerLock(userId, async (tx) => tx.bookmark.create({
      data: { ...data, category, userId, sortOrder: await this.nextOrder(tx, userId, category) },
      select: fields,
    }));
  }

  update(userId: string, id: string, category: string | undefined, data: Partial<BookmarkInput>) {
    if (category === undefined) {
      return this.prisma.client.bookmark.update({ where: { id, userId }, data, select: fields });
    }

    return this.withOwnerLock(userId, async (tx) => {
      const current = await tx.bookmark.findUniqueOrThrow({ where: { id, userId }, select: { category: true } });
      const sortOrder = current.category === category ? undefined : await this.nextOrder(tx, userId, category);
      return tx.bookmark.update({ where: { id, userId }, data: { ...data, category, sortOrder }, select: fields });
    });
  }

  remove(userId: string, id: string) {
    return this.withOwnerLock(userId, (tx) => tx.bookmark.delete({ where: { id, userId }, select: { id: true } }));
  }

  favorite(userId: string, id: string, isFavorite: boolean) {
    return this.prisma.client.bookmark.update({ where: { id, userId }, data: { isFavorite }, select: fields });
  }

  reorder(userId: string, category: string, ids: string[]) {
    return this.withOwnerLock(userId, async (tx) => {
      const current = await tx.bookmark.findMany({
        where: { userId, category },
        orderBy: sortBy,
        select: { id: true, sortOrder: true },
      });
      const positions = new Map(current.map((item) => [item.id, item.sortOrder]));
      if (ids.some((id) => !positions.has(id))) return null;

      const selected = new Set(ids);
      let next = 0;
      const changes = current.flatMap((item, index) => {
        const id = selected.has(item.id) ? ids[next++] : item.id;
        return positions.get(id) === index ? [] : [{ id, sort_order: index }];
      });
      if (!changes.length) return [];

      return tx.$queryRaw<{ id: string; sortOrder: number; updatedAt: Date }[]>`
        UPDATE bookmarks AS bookmark
        SET sort_order = change.sort_order, updated_at = CURRENT_TIMESTAMP
        FROM jsonb_to_recordset(${JSON.stringify(changes)}::jsonb) AS change(id uuid, sort_order integer)
        WHERE bookmark.id = change.id AND bookmark.user_id = ${userId}::uuid AND bookmark.category = ${category}
        RETURNING bookmark.id, bookmark.sort_order AS "sortOrder", bookmark.updated_at AS "updatedAt"
      `;
    });
  }
}
