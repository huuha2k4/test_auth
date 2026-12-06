import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { empty, first, forOwner, overdue, pageOf, pageResult, reorder, sql, utc } from './planner-db';
import { CreateTaskDto, TaskQuery, UpdateTaskDto } from './planner.dto';
import { CalendarTask, Task, TaskStatus } from './planner.types';

const categoryJoin = sql`LEFT JOIN planner_categories c ON c.id = t.category_id AND c.user_id = t.user_id`;
const taskOrder = sql`t.planned_date, t.sort_order, t.created_at, t.id`;

function taskFields(now: Date, compact: boolean) {
  return sql`t.id, t.title, t.planned_date::text AS "plannedDate", t.category_id AS "categoryId",
    t.priority, t.status, ${utc(sql`t.due_at`)} AS "dueAt", ${overdue(now)} AS overdue, t.sort_order AS "sortOrder",
    t.start_time::text AS "startTime", t.end_time::text AS "endTime",
    CASE WHEN c.id IS NOT NULL THEN jsonb_build_object('id', c.id, 'name', c.name, 'color', c.color, 'icon', c.icon) END AS category
    ${compact ? empty : sql`, t.description, ${utc(sql`t.completed_at`)} AS "completedAt", t.recurrence_id AS "recurrenceId",
      t.occurrence_date::text AS "occurrenceDate", ${utc(sql`t.created_at`)} AS "createdAt", ${utc(sql`t.updated_at`)} AS "updatedAt",
      jsonb_build_object('total', count(s.id)::int, 'done', count(s.id) FILTER (WHERE s.is_completed)::int,
        'completionRate', round(100.0 * count(s.id) FILTER (WHERE s.is_completed) / nullif(count(s.id), 0), 2)) AS checklist`}
  `;
}

const checklistJoin = sql`LEFT JOIN planner_subtasks s ON s.task_id = t.id`;

@Injectable()
export class TasksRepository {
  constructor(private readonly prisma: PrismaService) {}

  private select<T extends CalendarTask>(where: Prisma.Sql, now: Date, compact: boolean, page = empty, db = this.prisma.client as Prisma.TransactionClient) {
    return db.$queryRaw<T[]>`
      WITH selected AS (
        SELECT t.* FROM planner_tasks t WHERE ${where} ORDER BY ${taskOrder} ${page}
      )
      SELECT ${taskFields(now, compact)} FROM selected t ${categoryJoin}
      ${compact ? empty : checklistJoin}
      ${compact ? empty : sql`GROUP BY t.id, t.title, t.planned_date, t.category_id, t.priority, t.status, t.due_at,
        t.sort_order, t.start_time, t.end_time, t.description, t.completed_at, t.recurrence_id, t.occurrence_date,
        t.created_at, t.updated_at, c.id`}
      ORDER BY ${taskOrder}
    `;
  }

  async list(userId: string, query: TaskQuery, now: Date) {
    const { page, limit, offset } = pageOf(query);
    const term = query.q ? `%${query.q.replace(/[\\%_]/g, '\\$&')}%` : undefined;
    const rows = await this.select<Task>(sql`
      t.user_id = ${userId}::uuid
      ${query.from ? sql`AND t.planned_date >= ${query.from}::date` : empty}
      ${query.to ? sql`AND t.planned_date <= ${query.to}::date` : empty}
      ${query.status ? sql`AND t.status = ${query.status}` : empty}
      ${query.priority ? sql`AND t.priority = ${query.priority}` : empty}
      ${query.categoryId ? sql`AND t.category_id = ${query.categoryId}::uuid` : empty}
      ${query.overdue === undefined ? empty : sql`AND ${overdue(now)} = ${query.overdue === 'true'}`}
      ${term ? sql`AND (t.title ILIKE ${term} OR t.description ILIKE ${term})` : empty}
    `, now, false, sql`LIMIT ${limit + 1} OFFSET ${offset}`);
    return pageResult(rows, page, limit);
  }

  find(userId: string, id: string, now: Date, tx?: Prisma.TransactionClient) {
    return this.select<Task>(sql`t.user_id = ${userId}::uuid AND t.id = ${id}::uuid`, now, false, empty, tx).then(first);
  }

  range(userId: string, from: string, to: string, now: Date, compact: boolean) {
    return this.select<CalendarTask>(sql`t.user_id = ${userId}::uuid AND t.planned_date BETWEEN ${from}::date AND ${to}::date`, now, compact);
  }

  private async requireCategory(tx: Prisma.TransactionClient, userId: string, categoryId?: string | null) {
    if (categoryId) first(await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM planner_categories WHERE id = ${categoryId}::uuid AND user_id = ${userId}::uuid
    `);
  }

  private nextOrder(userId: string, date: string | Prisma.Sql) {
    return sql`(SELECT coalesce(max(target.sort_order) + 1, 0) FROM planner_tasks target
      WHERE target.user_id = ${userId}::uuid AND target.planned_date = ${date}::date)`;
  }

  create(userId: string, data: CreateTaskDto, date: string, now: Date) {
    return forOwner(this.prisma, userId, async (tx) => {
      await this.requireCategory(tx, userId, data.categoryId);
      const status = data.status ?? TaskStatus.TODO;
      const { id } = first(await tx.$queryRaw<{ id: string }[]>`
        INSERT INTO planner_tasks (user_id, category_id, title, description, planned_date, start_time,
          end_time, due_at, status, priority, completed_at, sort_order)
        VALUES (${userId}::uuid, ${data.categoryId ?? null}::uuid, ${data.title}, ${data.description ?? null},
          ${date}::date, ${data.startTime ?? null}::time, ${data.endTime ?? null}::time, ${data.dueAt ?? null}::timestamptz,
          ${status}, ${data.priority ?? 'MEDIUM'}, ${status === TaskStatus.DONE ? now.toISOString() : null}::timestamptz, ${this.nextOrder(userId, date)})
        RETURNING id
      `);
      return this.find(userId, id, now, tx);
    });
  }

  update(userId: string, id: string, data: UpdateTaskDto, now: Date, validate: (current: Task) => void) {
    return forOwner(this.prisma, userId, async (tx) => {
      const current = await this.find(userId, id, now, tx);
      validate(current);
      await this.requireCategory(tx, userId, data.categoryId);
      const sets: Prisma.Sql[] = [];
      if (data.title !== undefined) sets.push(sql`title = ${data.title}`);
      if (data.description !== undefined) sets.push(sql`description = ${data.description}`);
      if (data.categoryId !== undefined) sets.push(sql`category_id = ${data.categoryId}::uuid`);
      if (data.startTime !== undefined) sets.push(sql`start_time = ${data.startTime}::time`);
      if (data.endTime !== undefined) sets.push(sql`end_time = ${data.endTime}::time`);
      if (data.dueAt !== undefined) sets.push(sql`due_at = ${data.dueAt}::timestamptz`);
      if (data.priority !== undefined) sets.push(sql`priority = ${data.priority}`);
      if (data.plannedDate !== undefined && data.plannedDate !== current.plannedDate) {
        sets.push(sql`planned_date = ${data.plannedDate}::date`, sql`sort_order = ${this.nextOrder(userId, data.plannedDate)}`);
      }
      if (data.status !== undefined && data.status !== current.status) {
        sets.push(sql`status = ${data.status}`, sql`completed_at = ${data.status === TaskStatus.DONE ? now.toISOString() : null}::timestamptz`);
      }
      if (!sets.length) return current;
      await tx.$executeRaw`UPDATE planner_tasks SET ${Prisma.join(sets)} WHERE id = ${id}::uuid AND user_id = ${userId}::uuid`;
      if (data.status === TaskStatus.DONE || data.status === TaskStatus.CANCELLED) {
        await tx.$executeRaw`
          UPDATE planner_reminders SET status = 'CANCELLED'
          WHERE task_id = ${current.id}::uuid AND status = 'PENDING'
        `;
      }
      return this.find(userId, id, now, tx);
    });
  }

  remove(userId: string, id: string) {
    return forOwner(this.prisma, userId, (tx) => tx.$queryRaw<{ id: string }[]>`
      DELETE FROM planner_tasks WHERE id = ${id}::uuid AND user_id = ${userId}::uuid RETURNING id
    `.then(first));
  }

  reorder(userId: string, date: string, ids: string[]) {
    return forOwner(this.prisma, userId, (tx) =>
      reorder(tx, sql`planner_tasks`, sql`user_id = ${userId}::uuid AND planned_date = ${date}::date`, ids));
  }

  duplicate(userId: string, sourceId: string, date: string | undefined, now: Date) {
    return forOwner(this.prisma, userId, async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        WITH source AS (
          SELECT *, coalesce(${date ?? null}::date, planned_date) AS target_date
          FROM planner_tasks WHERE id = ${sourceId}::uuid AND user_id = ${userId}::uuid
        ), copied AS (
          INSERT INTO planner_tasks (user_id, category_id, title, description, planned_date, start_time,
            end_time, due_at, priority, sort_order)
          SELECT user_id, category_id, title, description, target_date, start_time, end_time, due_at, priority,
            ${this.nextOrder(userId, sql`source.target_date`)}
          FROM source RETURNING id
        ), checklist AS (
          INSERT INTO planner_subtasks (task_id, title, sort_order)
          SELECT copied.id, s.title, (row_number() OVER (ORDER BY s.sort_order, s.created_at, s.id) - 1)::int FROM copied
          JOIN planner_subtasks s ON s.task_id = ${sourceId}::uuid
        )
        SELECT id FROM copied
      `;
      if (!rows.length) throw new NotFoundException('Không tìm thấy công việc.');
      return this.find(userId, rows[0].id, now, tx);
    });
  }
}
