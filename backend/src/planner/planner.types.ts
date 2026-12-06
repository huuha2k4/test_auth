export enum TaskStatus { TODO = 'TODO', IN_PROGRESS = 'IN_PROGRESS', DONE = 'DONE', CANCELLED = 'CANCELLED' }
export enum TaskPriority { LOW = 'LOW', MEDIUM = 'MEDIUM', HIGH = 'HIGH', URGENT = 'URGENT' }
export enum Frequency { DAILY = 'DAILY', WEEKLY = 'WEEKLY', MONTHLY = 'MONTHLY', YEARLY = 'YEARLY' }
export enum ReminderStatus { PENDING = 'PENDING', SENT = 'SENT', FAILED = 'FAILED', CANCELLED = 'CANCELLED' }

export type Counts = { total: number; done: number; inProgress: number; overdue: number; cancelled: number };

export type Category = {
  id: string; name: string; color: string; icon: string | null; sortOrder: number;
  createdAt: Date; updatedAt: Date;
};

export type CalendarTask = {
  id: string; title: string; plannedDate: string; categoryId: string | null;
  priority: TaskPriority; status: TaskStatus; dueAt: Date | null; overdue: boolean; sortOrder: number;
  startTime: string | null; endTime: string | null;
  category: Pick<Category, 'id' | 'name' | 'color' | 'icon'> | null;
};

export type Task = CalendarTask & {
  description: string | null; completedAt: Date | null; recurrenceId: string | null; occurrenceDate: string | null;
  createdAt: Date; updatedAt: Date; checklist: { total: number; done: number; completionRate: number | null };
};

export type DailyPlan = {
  id: string; date: string; mainFocus: string | null; dailyNote: string | null;
  reflection: string | null; createdAt: Date; updatedAt: Date;
};

export type Subtask = {
  id: string; taskId: string; title: string; isCompleted: boolean; sortOrder: number;
  completedAt: Date | null; createdAt: Date; updatedAt: Date;
};

export type Recurrence = {
  id: string; taskId: string; frequency: Frequency; repeatInterval: number; daysOfWeek: number[] | null;
  endDate: string | null; nextRunAt: Date | null; timezone: string; isActive: boolean; anchorDate: string;
  createdAt: Date; updatedAt: Date;
};

export type Reminder = {
  id: string; taskId: string; remindAt: Date; channel: 'IN_APP' | 'EMAIL' | 'PUSH';
  status: ReminderStatus; sentAt: Date | null; createdAt: Date; updatedAt: Date;
};
