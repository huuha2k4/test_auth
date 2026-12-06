import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { empty, first, forOwner, ownedTask, pageOf, pageResult, sql, utc } from './planner-db';
import { PageQuery } from './planner.dto';
import { Rule } from './recurrence-calendar';
import { Recurrence } from './planner.types';

type StoredRecurrence = Recurrence & { nextDate: string | null };
type Settings = Rule & { isActive: boolean; nextDate: string | null };
const fields = sql`r.id, r.task_id AS "taskId", r.frequency, r.repeat_interval AS "repeatInterval",
  r.days_of_week AS "daysOfWeek", r.end_date::text AS "endDate", ${utc(sql`r.next_run_at`)} AS "nextRunAt", r.timezone,
  r.is_active AS "isActive", ${utc(sql`r.created_at`)} AS "createdAt", ${utc(sql`r.updated_at`)} AS "updatedAt",
  coalesce(t.occurrence_date, t.planned_date)::text AS "anchorDate"`;

@Injectable()
export class RecurrencesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, query: PageQuery) {
    const { page, limit, offset } = pageOf(query);
    const rows = await this.prisma.client.$queryRaw<Recurrence[]>`
      SELECT ${fields} FROM planner_recurrences r JOIN planner_tasks t ON t.id = r.task_id
      WHERE t.user_id = ${userId}::uuid ORDER BY r.created_at, r.id LIMIT ${limit + 1} OFFSET ${offset}
    `;
    return pageResult(rows, page, limit);
  }

  private load(tx: Prisma.TransactionClient, userId: string, id: string, dueAt?: Date) {
    return tx.$queryRaw<StoredRecurrence[]>`
      SELECT ${fields}, (r.next_run_at AT TIME ZONE r.timezone)::date::text AS "nextDate"
      FROM planner_recurrences r JOIN planner_tasks t ON t.id = r.task_id
      WHERE r.id = ${id}::uuid AND t.user_id = ${userId}::uuid
        ${dueAt ? sql`AND r.is_active AND r.next_run_at <= ${dueAt.toISOString()}::timestamptz` : empty}
    `;
  }

  async find(userId: string, id: string) {
    return this.publicRecord(first(await this.load(this.prisma.client, userId, id)));
  }

  private publicRecord({ nextDate: _nextDate, ...record }: StoredRecurrence): Recurrence {
    return record;
  }

  create(userId: string, taskId: string, settings: (date: string) => Settings) {
    return forOwner(this.prisma, userId, async (tx) => {
      const task = await ownedTask(tx, userId, taskId);
      if (task.recurrenceId) throw new ConflictException('Chỉ có thể tạo lịch lặp từ một công việc gốc.');
      const rule = settings(task.plannedDate);
      const inserted = await tx.$queryRaw<{ id: string }[]>`
        INSERT INTO planner_recurrences (task_id, frequency, repeat_interval, days_of_week, end_date, timezone, is_active, next_run_at)
        VALUES (${taskId}::uuid, ${rule.frequency}, ${rule.repeatInterval}, ${rule.daysOfWeek}::smallint[],
          ${rule.endDate}::date, ${rule.timezone}, ${rule.isActive},
          (${rule.nextDate}::date::timestamp AT TIME ZONE ${rule.timezone}))
        ON CONFLICT (task_id) DO NOTHING RETURNING id
      `;
      if (!inserted.length) throw new ConflictException('Công việc đã có lịch lặp.');
      await tx.$executeRaw`
        UPDATE planner_tasks SET occurrence_date = planned_date WHERE id = ${taskId}::uuid AND user_id = ${userId}::uuid
      `;
      return this.publicRecord(first(await this.load(tx, userId, inserted[0].id)));
    });
  }

  update(userId: string, id: string, settings: (current: StoredRecurrence) => Settings) {
    return forOwner(this.prisma, userId, async (tx) => {
      const current = first(await this.load(tx, userId, id));
      const rule = settings(current);
      await tx.$executeRaw`
        UPDATE planner_recurrences SET frequency = ${rule.frequency}, repeat_interval = ${rule.repeatInterval},
          days_of_week = ${rule.daysOfWeek}::smallint[], end_date = ${rule.endDate}::date,
          timezone = ${rule.timezone}, is_active = ${rule.isActive},
          next_run_at = (${rule.nextDate}::date::timestamp AT TIME ZONE ${rule.timezone})
        WHERE id = ${id}::uuid
      `;
      // Older rules may not have stored an independent anchor yet.
      await tx.$executeRaw`
        UPDATE planner_tasks SET occurrence_date = planned_date
        WHERE id = ${current.taskId}::uuid AND user_id = ${userId}::uuid AND occurrence_date IS NULL
      `;
      return this.publicRecord(first(await this.load(tx, userId, id)));
    });
  }

  remove(userId: string, id: string) {
    return forOwner(this.prisma, userId, (tx) => tx.$queryRaw<{ id: string }[]>`
      DELETE FROM planner_recurrences r USING planner_tasks t
      WHERE r.id = ${id}::uuid AND t.id = r.task_id AND t.user_id = ${userId}::uuid RETURNING r.id
    `.then(first));
  }

  due(now: Date, limit: number) {
    return this.prisma.client.$queryRaw<{ id: string; userId: string }[]>`
      SELECT r.id, t.user_id AS "userId" FROM planner_recurrences r JOIN planner_tasks t ON t.id = r.task_id
      WHERE r.is_active AND r.next_run_at <= ${now.toISOString()}::timestamptz ORDER BY r.next_run_at, r.id LIMIT ${limit}
    `;
  }

  generate(
    userId: string, id: string, now: Date,
    batch: (current: StoredRecurrence) => { dates: string[]; nextDate: string | null },
  ) {
    return forOwner(this.prisma, userId, async (tx) => {
      const [rule] = await this.load(tx, userId, id, now);
      if (!rule) return 0;
      const { dates, nextDate } = batch(rule);
      const created = dates.length ? await this.insertOccurrences(tx, userId, rule, dates) : 0;
      await tx.$executeRaw`
        UPDATE planner_recurrences SET next_run_at = (${nextDate}::date::timestamp AT TIME ZONE timezone)
        WHERE id = ${id}::uuid
      `;
      return created;
    });
  }

  private async insertOccurrences(tx: Prisma.TransactionClient, userId: string, rule: StoredRecurrence, dates: string[]) {
    const [{ count }] = await tx.$queryRaw<{ count: number }[]>`
      WITH dates AS (SELECT DISTINCT day FROM unnest(${dates}::date[]) AS input(day)),
      current_order AS (
        SELECT t.planned_date, max(t.sort_order) + 1 AS next_order
        FROM planner_tasks t JOIN dates d ON d.day = t.planned_date
        WHERE t.user_id = ${userId}::uuid GROUP BY t.planned_date
      ), created AS (
        INSERT INTO planner_tasks (user_id, category_id, title, description, planned_date, start_time,
          end_time, due_at, priority, sort_order, recurrence_id, occurrence_date)
        SELECT t.user_id, t.category_id, t.title, t.description, d.day, t.start_time, t.end_time,
          ((t.due_at AT TIME ZONE ${rule.timezone}) + (d.day - t.planned_date) * interval '1 day') AT TIME ZONE ${rule.timezone},
          t.priority, coalesce(o.next_order, 0), ${rule.id}::uuid, d.day
        FROM planner_tasks t CROSS JOIN dates d LEFT JOIN current_order o ON o.planned_date = d.day
        WHERE t.id = ${rule.taskId}::uuid AND t.user_id = ${userId}::uuid
        ON CONFLICT (recurrence_id, occurrence_date) WHERE recurrence_id IS NOT NULL DO NOTHING
        RETURNING id
      ), checklist AS (
        SELECT title, (row_number() OVER (ORDER BY sort_order, created_at, id) - 1)::int AS position
        FROM planner_subtasks WHERE task_id = ${rule.taskId}::uuid
      ), copied AS (
        INSERT INTO planner_subtasks (task_id, title, sort_order)
        SELECT created.id, checklist.title, checklist.position FROM created CROSS JOIN checklist
      )
      SELECT count(*)::int FROM created
    `;
    return count;
  }
}
