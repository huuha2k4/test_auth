import { Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { setTimeout as delay } from 'node:timers/promises';
import { Prisma } from '../generated/prisma/client';
import { RecurrencesService } from './recurrences.service';
import { RemindersService } from './reminders.service';

function retryable(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (['P1001', 'P1002', 'P1017', 'P2024', 'P2028', 'P2034', 'P2037'].includes(error.code)) return true;
  const code = error.meta?.code;
  return error.code === 'P2010' && typeof code === 'string'
    && (code.startsWith('08') || ['40001', '40P01', '55P03', '57014', '57P01'].includes(code));
}

@Injectable()
export class PlannerScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  private stopped = false;

  constructor(private readonly recurrences: RecurrencesService, private readonly reminders: RemindersService) {}

  onApplicationBootstrap() {
    if (process.env.PLANNER_SCHEDULER_ENABLED !== 'true' || process.env.VERCEL) return;
    this.schedule(0);
  }

  private schedule(ms: number) {
    this.timer = setTimeout(() => {
      this.running = this.runOnce().finally(() => {
        this.running = undefined;
        if (!this.stopped) this.schedule(60_000);
      });
    }, ms);
    this.timer.unref();
  }

  async onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running;
  }

  private async attempt<T>(job: string, action: () => Promise<T>) {
    try {
      try {
        return await action();
      } catch (error) {
        if (!retryable(error) || this.stopped) throw error;
        await delay(250);
        if (this.stopped) return undefined;
        return await action();
      }
    } catch {
      // Do not include Prisma errors, private task data, or database connection details in logs.
      console.warn(`Planner scheduler: ${job} failed.`);
      return undefined;
    }
  }

  async runOnce(now = new Date()) {
    if (this.stopped) return;
    await this.attempt('publish reminders', () => this.reminders.publishDue(now));
    if (this.stopped) return;
    const due = await this.attempt('list recurrences', () => this.recurrences.due(now));
    for (const rule of due ?? []) {
      if (this.stopped) break;
      await this.attempt('generate occurrences', () => this.recurrences.generate(rule.userId, rule.id, now));
    }
  }
}
