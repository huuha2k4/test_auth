import { ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { empty, first, forOwner, ownedTask, reorder, sql, utc } from './planner-db';
import { CreateCategoryDto, UpdateCategoryDto, UpdateSubtaskDto } from './planner.dto';
import { Category, Subtask } from './planner.types';

const categoryFields = sql`id, name, color, icon, sort_order AS "sortOrder",
  ${utc(sql`created_at`)} AS "createdAt", ${utc(sql`updated_at`)} AS "updatedAt"`;
const subtaskFields = sql`s.id, s.task_id AS "taskId", s.title, s.is_completed AS "isCompleted", s.sort_order AS "sortOrder",
  ${utc(sql`s.completed_at`)} AS "completedAt", ${utc(sql`s.created_at`)} AS "createdAt", ${utc(sql`s.updated_at`)} AS "updatedAt"`;

@Injectable()
export class ChecklistsRepository {
  constructor(private readonly prisma: PrismaService) {}

  categories(userId: string) {
    return this.prisma.client.$queryRaw<Category[]>`
      SELECT ${categoryFields} FROM planner_categories WHERE user_id = ${userId}::uuid ORDER BY sort_order, created_at, id
    `;
  }

  category(userId: string, id: string) {
    return this.prisma.client.$queryRaw<Category[]>`
      SELECT ${categoryFields} FROM planner_categories WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
    `.then(first);
  }

  saveCategory(userId: string, data: CreateCategoryDto | UpdateCategoryDto, id?: string) {
    return forOwner(this.prisma, userId, async (tx) => {
      if (id) first(await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM planner_categories WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
      `);
      if (data.name !== undefined) {
        const existing = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM planner_categories WHERE user_id = ${userId}::uuid
            AND lower(btrim(name)) = lower(${data.name})
            ${id ? sql`AND id <> ${id}::uuid` : empty}
          LIMIT 1
        `;
        if (existing.length) throw new ConflictException('Tên danh mục đã được sử dụng.');
      }
      if (id) {
        return tx.$queryRaw<Category[]>`
          UPDATE planner_categories SET name = coalesce(${data.name ?? null}, name),
            color = coalesce(${data.color?.toLowerCase() ?? null}, color),
            icon = ${data.icon === undefined ? sql`icon` : sql`${data.icon}`}
          WHERE id = ${id}::uuid AND user_id = ${userId}::uuid RETURNING ${categoryFields}
        `.then(first);
      }
      return tx.$queryRaw<Category[]>`
        INSERT INTO planner_categories (user_id, name, color, icon, sort_order)
        SELECT ${userId}::uuid, ${data.name}, ${data.color?.toLowerCase() ?? '#2563eb'},
          ${data.icon === undefined ? 'folder' : data.icon}, coalesce(max(sort_order) + 1, 0)
        FROM planner_categories WHERE user_id = ${userId}::uuid RETURNING ${categoryFields}
      `.then(first);
    });
  }

  removeCategory(userId: string, id: string) {
    return forOwner(this.prisma, userId, (tx) => tx.$queryRaw<{ id: string }[]>`
      DELETE FROM planner_categories WHERE id = ${id}::uuid AND user_id = ${userId}::uuid RETURNING id
    `.then(first));
  }

  reorderCategories(userId: string, ids: string[]) {
    return forOwner(this.prisma, userId, (tx) => reorder(tx, sql`planner_categories`, sql`user_id = ${userId}::uuid`, ids));
  }

  async subtasks(userId: string, taskId: string) {
    const db = this.prisma.client;
    await ownedTask(db, userId, taskId);
    return db.$queryRaw<Subtask[]>`
      SELECT ${subtaskFields} FROM planner_subtasks s JOIN planner_tasks t ON t.id = s.task_id
      WHERE s.task_id = ${taskId}::uuid AND t.user_id = ${userId}::uuid ORDER BY s.sort_order, s.created_at, s.id
    `;
  }

  addSubtask(userId: string, taskId: string, title: string) {
    return forOwner(this.prisma, userId, async (tx) => {
      await ownedTask(tx, userId, taskId);
      return tx.$queryRaw<Subtask[]>`
        INSERT INTO planner_subtasks AS s (task_id, title, sort_order)
        SELECT ${taskId}::uuid, ${title}, coalesce(max(sort_order) + 1, 0)
        FROM planner_subtasks WHERE task_id = ${taskId}::uuid RETURNING ${subtaskFields}
      `.then(first);
    });
  }

  updateSubtask(userId: string, id: string, data: UpdateSubtaskDto) {
    return forOwner(this.prisma, userId, (tx) => tx.$queryRaw<Subtask[]>`
      UPDATE planner_subtasks s SET title = coalesce(${data.title ?? null}, s.title),
        is_completed = coalesce(${data.isCompleted ?? null}::boolean, s.is_completed),
        completed_at = ${data.isCompleted === undefined ? sql`s.completed_at`
          : data.isCompleted ? sql`coalesce(s.completed_at, now())` : sql`NULL`}
      FROM planner_tasks t WHERE t.id = s.task_id AND t.user_id = ${userId}::uuid AND s.id = ${id}::uuid
      RETURNING ${subtaskFields}
    `.then(first));
  }

  removeSubtask(userId: string, id: string) {
    return forOwner(this.prisma, userId, (tx) => tx.$queryRaw<{ id: string }[]>`
      DELETE FROM planner_subtasks s USING planner_tasks t
      WHERE t.id = s.task_id AND t.user_id = ${userId}::uuid AND s.id = ${id}::uuid RETURNING s.id
    `.then(first));
  }

  reorderSubtasks(userId: string, taskId: string, ids: string[]) {
    return forOwner(this.prisma, userId, async (tx) => {
      await ownedTask(tx, userId, taskId);
      return reorder(tx, sql`planner_subtasks`, sql`task_id = ${taskId}::uuid`, ids);
    });
  }
}
