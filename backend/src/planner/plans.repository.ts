import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { countFields, first, sql, utc } from './planner-db';
import { DailyPlanDto } from './planner.dto';
import { Counts, DailyPlan } from './planner.types';

const fields = sql`id, plan_date::text AS date, main_focus AS "mainFocus",
  daily_note AS "dailyNote", reflection, ${utc(sql`created_at`)} AS "createdAt", ${utc(sql`updated_at`)} AS "updatedAt"`;

@Injectable()
export class PlansRepository {
  constructor(private readonly prisma: PrismaService) {}

  range(userId: string, from: string, to: string, notes: boolean) {
    return this.prisma.client.$queryRaw<(Pick<DailyPlan, 'date' | 'mainFocus'> & Partial<DailyPlan>)[]>`
      SELECT ${notes ? fields : sql`plan_date::text AS date, main_focus AS "mainFocus"`}
      FROM planner_daily_plans WHERE user_id = ${userId}::uuid AND plan_date BETWEEN ${from}::date AND ${to}::date
    `;
  }

  upsert(userId: string, date: string, data: DailyPlanDto) {
    return this.prisma.client.$queryRaw<DailyPlan[]>`
      INSERT INTO planner_daily_plans (user_id, plan_date, main_focus, daily_note, reflection)
      VALUES (${userId}::uuid, ${date}::date, ${data.mainFocus ?? null}, ${data.dailyNote ?? null}, ${data.reflection ?? null})
      ON CONFLICT (user_id, plan_date) DO UPDATE SET
        main_focus = ${data.mainFocus === undefined ? sql`planner_daily_plans.main_focus` : sql`EXCLUDED.main_focus`},
        daily_note = ${data.dailyNote === undefined ? sql`planner_daily_plans.daily_note` : sql`EXCLUDED.daily_note`},
        reflection = ${data.reflection === undefined ? sql`planner_daily_plans.reflection` : sql`EXCLUDED.reflection`}
      RETURNING ${fields}
    `.then(first);
  }

  statistics(userId: string, from: string, to: string, now: Date) {
    return this.prisma.client.$queryRaw<(Counts & { categoryId: string | null; aggregate: boolean })[]>`
      SELECT t.category_id AS "categoryId", grouping(t.category_id) = 1 AS aggregate, ${countFields(now)}
      FROM planner_tasks t
      WHERE t.user_id = ${userId}::uuid AND t.planned_date BETWEEN ${from}::date AND ${to}::date
      GROUP BY GROUPING SETS ((), (t.category_id))
      ORDER BY aggregate DESC, t.category_id NULLS LAST
    `;
  }

  categories(userId: string, now: Date) {
    return this.prisma.client.$queryRaw<(Counts & { categoryId: string })[]>`
      SELECT c.id AS "categoryId", ${countFields(now)}
      FROM planner_categories c LEFT JOIN planner_tasks t ON t.category_id = c.id AND t.user_id = c.user_id
      WHERE c.user_id = ${userId}::uuid GROUP BY c.id ORDER BY c.sort_order, c.created_at, c.id
    `;
  }
}
