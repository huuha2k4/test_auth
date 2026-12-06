import { ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { empty, first, forOwner, ownedTask, pageOf, pageResult, sql, utc } from './planner-db';
import { ReminderQuery } from './planner.dto';
import { Reminder, ReminderStatus, TaskStatus } from './planner.types';

const fields = sql`r.id, r.task_id AS "taskId", ${utc(sql`r.remind_at`)} AS "remindAt", r.channel, r.status,
  ${utc(sql`r.sent_at`)} AS "sentAt", ${utc(sql`r.created_at`)} AS "createdAt", ${utc(sql`r.updated_at`)} AS "updatedAt"`;

function requireOpen(status: string) {
  if (status === TaskStatus.DONE || status === TaskStatus.CANCELLED) {
    throw new ConflictException('Công việc đã hoàn thành hoặc đã hủy.');
  }
}

@Injectable()
export class RemindersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, query: ReminderQuery) {
    const { page, limit, offset } = pageOf(query);
    if (query.taskId) await ownedTask(this.prisma.client, userId, query.taskId);
    const rows = await this.prisma.client.$queryRaw<(Reminder & { taskTitle: string })[]>`
      SELECT ${fields}, t.title AS "taskTitle"
      FROM planner_reminders r JOIN planner_tasks t ON t.id = r.task_id
      WHERE t.user_id = ${userId}::uuid
        ${query.taskId ? sql`AND r.task_id = ${query.taskId}::uuid` : empty}
        ${query.status ? sql`AND r.status = ${query.status}` : empty}
        ${query.sentAfter ? sql`AND r.channel = 'IN_APP' AND r.status = 'SENT'
          AND r.sent_at >= ${query.sentAfter}::timestamptz AND t.status IN ('TODO', 'IN_PROGRESS')` : empty}
      ORDER BY ${query.sentAfter ? sql`r.sent_at, r.id` : sql`r.remind_at DESC, r.id`}
      LIMIT ${limit + 1} OFFSET ${offset}
    `;
    return pageResult(rows, page, limit);
  }

  create(userId: string, taskId: string, remindAt: string) {
    return forOwner(this.prisma, userId, async (tx) => {
      requireOpen((await ownedTask(tx, userId, taskId, true)).status);
      const rows = await tx.$queryRaw<Reminder[]>`
        INSERT INTO planner_reminders AS r (task_id, remind_at) VALUES (${taskId}::uuid, ${remindAt}::timestamptz)
        ON CONFLICT (task_id, remind_at, channel) DO NOTHING RETURNING ${fields}
      `;
      if (!rows.length) throw new ConflictException('Đã có nhắc nhở IN_APP tại thời điểm này.');
      return rows[0];
    });
  }

  update(userId: string, id: string, remindAt: string) {
    return forOwner(this.prisma, userId, async (tx) => {
      const current = first(await tx.$queryRaw<Reminder[]>`
        SELECT ${fields} FROM planner_reminders r JOIN planner_tasks t ON t.id = r.task_id
        WHERE r.id = ${id}::uuid AND t.user_id = ${userId}::uuid
      `);
      requireOpen((await ownedTask(tx, userId, current.taskId, true)).status);
      if (current.channel !== 'IN_APP') throw new ConflictException('Kênh nhắc nhở chưa được hỗ trợ.');
      const duplicate = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM planner_reminders WHERE task_id = ${current.taskId}::uuid
          AND channel = 'IN_APP' AND remind_at = ${remindAt}::timestamptz AND id <> ${id}::uuid
      `;
      if (duplicate.length) throw new ConflictException('Đã có nhắc nhở IN_APP tại thời điểm này.');
      const rows = await tx.$queryRaw<Reminder[]>`
        UPDATE planner_reminders r SET remind_at = ${remindAt}::timestamptz, status = 'PENDING', sent_at = NULL
        WHERE r.id = ${id}::uuid AND r.status <> 'SENT' RETURNING ${fields}
      `;
      if (!rows.length) throw new ConflictException('Nhắc nhở đã được đưa vào hộp thông báo.');
      return rows[0];
    });
  }

  cancel(userId: string, id: string) {
    return forOwner(this.prisma, userId, async (tx) => {
      const [updated] = await tx.$queryRaw<Reminder[]>`
        UPDATE planner_reminders r SET status = 'CANCELLED'
        FROM planner_tasks t WHERE r.id = ${id}::uuid AND t.id = r.task_id AND t.user_id = ${userId}::uuid
          AND r.status IN ('PENDING', 'FAILED') RETURNING ${fields}
      `;
      if (updated) return updated;
      const current = first(await tx.$queryRaw<Reminder[]>`
        SELECT ${fields} FROM planner_reminders r JOIN planner_tasks t ON t.id = r.task_id
        WHERE r.id = ${id}::uuid AND t.user_id = ${userId}::uuid
      `);
      if (current.status === ReminderStatus.CANCELLED) return current;
      throw new ConflictException('Nhắc nhở đã được đưa vào hộp thông báo.');
    });
  }

  publishDue(now: Date, limit: number) {
    const cutoff = now.toISOString();
    return this.prisma.client.$queryRaw<{ id: string; status: ReminderStatus }[]>`
      WITH due AS MATERIALIZED (
        SELECT r.id, t.status AS task_status, r.channel
        FROM planner_reminders r JOIN planner_tasks t ON t.id = r.task_id
        WHERE r.status = 'PENDING' AND r.remind_at <= ${cutoff}::timestamptz
        ORDER BY r.remind_at, r.id LIMIT ${limit}
        FOR NO KEY UPDATE OF t SKIP LOCKED
      )
      UPDATE planner_reminders r SET
        status = CASE WHEN due.task_status IN ('DONE', 'CANCELLED') THEN 'CANCELLED'
          WHEN due.channel = 'IN_APP' THEN 'SENT' ELSE 'FAILED' END,
        sent_at = CASE WHEN due.task_status IN ('TODO', 'IN_PROGRESS') AND due.channel = 'IN_APP'
          THEN ${cutoff}::timestamptz ELSE NULL END
      FROM due WHERE r.id = due.id AND r.status = 'PENDING' AND r.remind_at <= ${cutoff}::timestamptz
      RETURNING r.id, r.status
    `;
  }
}
