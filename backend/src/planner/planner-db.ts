import { NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PageQuery } from './planner.dto';

export const sql = Prisma.sql;
export const empty = Prisma.empty;

// The Prisma pg adapter treats returned timestamp fields as UTC wall-clock values.
// Normalize in SQL so the session's TimeZone cannot shift API timestamps.
export function utc(column: Prisma.Sql) {
  return sql`(${column} AT TIME ZONE 'UTC')`;
}

export function first<T>(rows: T[]): T {
  if (!rows.length) throw new NotFoundException('Không tìm thấy dữ liệu Planner.');
  return rows[0];
}

export function forOwner<T>(prisma: PrismaService, userId: string, action: (tx: Prisma.TransactionClient) => Promise<T>) {
  return prisma.client.$transaction(async (tx) => {
    // Serialize Planner mutations per owner while allowing foreign key checks to take KEY SHARE.
    first(await tx.$queryRaw<{ id: string }[]>`SELECT id FROM users WHERE id = ${userId}::uuid FOR NO KEY UPDATE`);
    return action(tx);
  }, { maxWait: 5000, timeout: 10_000 });
}

export function pageOf(query: PageQuery) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 50;
  return { page, limit, offset: (page - 1) * limit };
}

export function pageResult<T>(rows: T[], page: number, limit: number) {
  return { items: rows.slice(0, limit), page, limit, hasMore: rows.length > limit };
}

export function countFields(now: Date) {
  return sql`
    count(*) FILTER (WHERE t.status <> 'CANCELLED')::int AS total,
    count(*) FILTER (WHERE t.status = 'DONE')::int AS done,
    count(*) FILTER (WHERE t.status = 'IN_PROGRESS')::int AS "inProgress",
    count(*) FILTER (WHERE ${overdue(now)})::int AS overdue,
    count(*) FILTER (WHERE t.status = 'CANCELLED')::int AS cancelled
  `;
}

export function overdue(now: Date) {
  return sql`(t.status IN ('TODO', 'IN_PROGRESS') AND t.due_at IS NOT NULL AND t.due_at < ${now.toISOString()}::timestamptz)`;
}

export function ownedTask(tx: Prisma.TransactionClient, userId: string, taskId: string, lock = false) {
  return tx.$queryRaw<{ id: string; status: string; plannedDate: string; anchorDate: string; recurrenceId: string | null }[]>`
    SELECT id, status, planned_date::text AS "plannedDate",
      coalesce(occurrence_date, planned_date)::text AS "anchorDate", recurrence_id AS "recurrenceId"
    FROM planner_tasks WHERE id = ${taskId}::uuid AND user_id = ${userId}::uuid
    ${lock ? sql`FOR NO KEY UPDATE` : empty}
  `.then(first);
}

// Reorder selected items within their existing slots and normalize the complete group's order.
// The identifier and scope fragments come from repositories, never from a request.
export async function reorder(
  tx: Prisma.TransactionClient, table: Prisma.Sql, scope: Prisma.Sql, ids: string[],
) {
  const [result] = await tx.$queryRaw<{ matched: number }[]>`
    WITH requested AS (
      SELECT id, ord FROM unnest(${ids}::uuid[]) WITH ORDINALITY AS input(id, ord)
    ), current_order AS (
      SELECT id, row_number() OVER (ORDER BY sort_order, created_at, id) - 1 AS position
      FROM ${table} WHERE ${scope}
    ), slots AS (
      SELECT position, row_number() OVER (ORDER BY position) AS ord
      FROM current_order JOIN requested USING (id)
    ), tally AS (SELECT count(*)::int AS matched FROM slots), new_order AS (
      SELECT requested.id, slots.position FROM requested JOIN slots USING (ord)
      UNION ALL
      SELECT id, position FROM current_order WHERE NOT EXISTS (SELECT 1 FROM requested WHERE requested.id = current_order.id)
    ), updated AS (
      UPDATE ${table} AS target SET sort_order = new_order.position::int
      FROM new_order, tally WHERE target.id = new_order.id AND tally.matched = ${ids.length}
        AND target.sort_order <> new_order.position
    )
    SELECT matched FROM tally
  `;
  if (result.matched !== ids.length) throw new NotFoundException('Không tìm thấy đủ mục trong danh sách cần sắp xếp.');
  return { ids };
}
