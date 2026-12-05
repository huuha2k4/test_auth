import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { SearchDto } from './dto/knowledge.dto';
import { recentOrder } from './documents.service';
import { documentFields, folderFields, pageResult, pagination, siblingOrder } from './knowledge-db';

type SearchHit = { id: string; type: 'folder' | 'document'; title: string; folderId: string | null; preview: string };
type SearchRow = { total: number } & (SearchHit | { id: null });

@Injectable()
export class KnowledgeService {
  constructor(private readonly prisma: PrismaService) {}

  async search(userId: string, query: SearchDto) {
    const { skip, take } = pagination(query);
    const rows = await this.prisma.client.$queryRaw<SearchRow[]>`
      WITH term(value) AS (SELECT lower(${query.q}::text COLLATE "und-x-icu")), hits AS (
        SELECT f.id, 'folder' AS type, f.name AS title, f.parent_id AS "folderId",
          LEFT(COALESCE(f.description, ''), 180) AS preview, 0 AS rank, f.updated_at
        FROM knowledge_folders f CROSS JOIN term
        WHERE f.user_id = ${userId}::uuid AND strpos(lower(f.name COLLATE "und-x-icu"), term.value) > 0
        UNION ALL
        SELECT d.id, 'document' AS type, d.title, d.folder_id AS "folderId",
          SUBSTRING(d.content_text FROM GREATEST(1, match.body - 45) FOR 180) AS preview,
          CASE WHEN match.heading > 0 THEN 0 ELSE 1 END AS rank, d.updated_at
        FROM knowledge_documents d CROSS JOIN term
        CROSS JOIN LATERAL (
          SELECT strpos(lower(d.title COLLATE "und-x-icu"), term.value) AS heading,
            strpos(lower(d.content_text COLLATE "und-x-icu"), term.value) AS body
        ) match
        WHERE d.user_id = ${userId}::uuid AND (match.heading > 0 OR match.body > 0)
      ), paged AS (
        SELECT * FROM hits ORDER BY rank, updated_at DESC, id LIMIT ${take} OFFSET ${skip}
      )
      SELECT paged.id, paged.type, paged.title, paged."folderId", paged.preview, counts.total
      FROM (SELECT count(*)::integer AS total FROM hits) counts LEFT JOIN paged ON true
      ORDER BY paged.rank, paged.updated_at DESC, paged.id
    `;
    const items = rows.flatMap(({ total, ...hit }) => hit.id === null ? [] : [hit]);
    return pageResult(items, rows[0]?.total ?? 0, query);
  }

  async overview(userId: string) {
    const db = this.prisma.client;
    const [folderCount, documentCount, favoriteCount, rootFolders, recentlyUpdated, recentlyViewed] = await db.$transaction([
      db.knowledgeFolder.count({ where: { userId } }),
      db.knowledgeDocument.count({ where: { userId } }),
      db.knowledgeDocument.count({ where: { userId, isFavorite: true } }),
      db.knowledgeFolder.findMany({ where: { userId, parentId: null }, take: 10, orderBy: [...siblingOrder], select: folderFields }),
      db.knowledgeDocument.findMany({ where: { userId }, take: 10, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], select: documentFields }),
      db.knowledgeDocument.findMany({ where: { userId, lastViewedAt: { not: null } }, take: 10, orderBy: recentOrder, select: documentFields }),
    ], { isolationLevel: 'RepeatableRead' });
    return { folderCount, documentCount, favoriteCount, rootFolders, recentlyUpdated, recentlyViewed };
  }
}
