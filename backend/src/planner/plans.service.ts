import { BadRequestException, Injectable } from '@nestjs/common';
import {
  addDays, completion, daysBetween, localDate, monthEnd, monthStart, requireDate, requireRange, weekday, weekStart,
} from './planner-calendar';
import { DailyPlanDto, MonthQuery } from './planner.dto';
import { CalendarTask, Counts, TaskStatus } from './planner.types';
import { PlansRepository } from './plans.repository';
import { TasksRepository } from './tasks.repository';

export function progress({ total, done, inProgress, overdue, cancelled }: Counts) {
  return { total, done, incomplete: total - done, inProgress, overdue, cancelled, completionRate: completion(total, done) };
}

export function taskCounts(tasks: CalendarTask[]) {
  const counts: Counts = { total: 0, done: 0, inProgress: 0, overdue: 0, cancelled: 0 };
  for (const task of tasks) {
    if (task.status === TaskStatus.CANCELLED) {
      counts.cancelled++;
      continue;
    }
    counts.total++;
    if (task.status === TaskStatus.DONE) counts.done++;
    if (task.status === TaskStatus.IN_PROGRESS) counts.inProgress++;
    if (task.overdue) counts.overdue++;
  }
  return counts;
}

@Injectable()
export class PlansService {
  constructor(private readonly plans: PlansRepository, private readonly tasks: TasksRepository) {}

  private async view(userId: string, from: string, to: string, notes: boolean, compact: boolean, now: Date) {
    requireRange(from, to, 42);
    const [plans, tasks] = await Promise.all([
      this.plans.range(userId, from, to, notes),
      this.tasks.range(userId, from, to, now, compact),
    ]);
    const plansByDate = new Map(plans.map((plan) => [plan.date, plan]));
    const tasksByDate = new Map<string, CalendarTask[]>();
    for (const task of tasks) {
      const dayTasks = tasksByDate.get(task.plannedDate);
      if (dayTasks) dayTasks.push(task);
      else tasksByDate.set(task.plannedDate, [task]);
    }
    const days = Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => {
      const date = addDays(from, i);
      const plan = plansByDate.get(date);
      const dayTasks = tasksByDate.get(date) ?? [];
      return {
        date, weekday: weekday(date), mainFocus: plan?.mainFocus ?? null,
        ...(notes ? { dailyNote: plan?.dailyNote ?? null, reflection: plan?.reflection ?? null } : {}),
        tasks: dayTasks, progress: progress(taskCounts(dayTasks)),
      };
    });
    return { days, tasks };
  }

  async today(userId: string, timezone?: string) {
    const now = new Date();
    return this.day(userId, localDate(now, timezone), now);
  }

  async day(userId: string, date: string, now = new Date()) {
    const { days } = await this.view(userId, date, date, true, false, now);
    return days[0];
  }

  async week(userId: string, date: string) {
    const from = weekStart(date);
    const to = addDays(from, 6);
    const { days, tasks } = await this.view(userId, from, to, false, false, new Date());
    return { from, to, days, progress: progress(taskCounts(tasks)) };
  }

  async month(userId: string, query: MonthQuery) {
    const { year, month } = query;
    const from = monthStart(year, month);
    const to = monthEnd(year, month);
    const adjacent = query.includeAdjacent === 'true';
    const gridFrom = adjacent && from !== '0001-01-01' ? weekStart(from) : from;
    const gridTo = adjacent && to !== '9999-12-31' ? addDays(to, 7 - weekday(to)) : to;
    const { days, tasks } = await this.view(userId, gridFrom, gridTo, false, true, new Date());
    return {
      year, month, from, to,
      days: days.map((day) => ({ ...day, inMonth: day.date >= from && day.date <= to })),
      progress: progress(taskCounts(tasks.filter((task) => task.plannedDate >= from && task.plannedDate <= to))),
    };
  }

  upsert(userId: string, date: string, data: DailyPlanDto) {
    requireDate(date);
    if (data.mainFocus === undefined && data.dailyNote === undefined && data.reflection === undefined) {
      throw new BadRequestException('Cần ít nhất một trường kế hoạch ngày.');
    }
    return this.plans.upsert(userId, date, data);
  }

  async statistics(userId: string, from: string, to: string) {
    requireRange(from, to);
    const [total, ...categories] = await this.plans.statistics(userId, from, to, new Date());
    return {
      from, to, progress: progress(total),
      byCategory: categories.map((item) => ({ categoryId: item.categoryId, progress: progress(item) })),
    };
  }

  async categoryStatistics(userId: string) {
    const rows = await this.plans.categories(userId, new Date());
    return rows.map((item) => ({ categoryId: item.categoryId, progress: progress(item) }));
  }
}
