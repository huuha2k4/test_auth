import { authenticatedApi, type ResponseBody } from '../api';

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type Frequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export type ReminderStatus = 'PENDING' | 'SENT' | 'FAILED' | 'CANCELLED';

export interface PlannerCounts {
  total: number;
  done: number;
  inProgress: number;
  overdue: number;
  cancelled: number;
}

export interface ProgressSummary extends PlannerCounts {
  completionRate: number | null;
}

export interface PlannerCategoryRef {
  id: string;
  name: string;
  color: string;
  icon: string | null;
}

export interface PlannerCategory extends PlannerCategoryRef {
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarTask {
  id: string;
  title: string;
  plannedDate: string;
  categoryId: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  dueAt: string | null;
  overdue: boolean;
  sortOrder: number;
  startTime: string | null;
  endTime: string | null;
  category: PlannerCategoryRef | null;
}

export interface ChecklistSummary {
  total: number;
  done: number;
  completionRate: number | null;
}

export interface PlannerTask extends CalendarTask {
  description: string | null;
  completedAt: string | null;
  recurrenceId: string | null;
  occurrenceDate: string | null;
  createdAt: string;
  updatedAt: string;
  checklist: ChecklistSummary;
}

export interface Subtask {
  id: string;
  taskId: string;
  title: string;
  isCompleted: boolean;
  sortOrder: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Recurrence {
  id: string;
  taskId: string;
  frequency: Frequency;
  repeatInterval: number;
  daysOfWeek: number[] | null;
  endDate: string | null;
  nextRunAt: string | null;
  timezone: string;
  isActive: boolean;
  anchorDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface Reminder {
  id: string;
  taskId: string;
  remindAt: string;
  channel: 'IN_APP' | 'EMAIL' | 'PUSH';
  status: ReminderStatus;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlannerTaskDetail extends PlannerTask {
  subtasks: Subtask[];
  recurrence: Recurrence | null;
  reminders: Reminder[];
}

export interface DailyPlan {
  id: string;
  date: string;
  mainFocus: string | null;
  dailyNote: string | null;
  reflection: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TodayResponse {
  date: string;
  tasks: PlannerTask[];
  overdue?: PlannerTask[];
  dailyPlan: DailyPlan | null;
  progress: ProgressSummary;
}

export interface DayResponse {
  date: string;
  tasks: PlannerTask[];
  dailyPlan: DailyPlan | null;
  progress: ProgressSummary;
}

export interface WeekDay {
  date: string;
  dailyPlan: { mainFocus: string | null } | null;
  tasks: PlannerTask[];
  progress: ProgressSummary;
}

export interface WeekResponse {
  startDate: string;
  endDate: string;
  days: WeekDay[];
  progress: ProgressSummary;
}

export interface MonthDay {
  date: string;
  inMonth: boolean;
  hasMainFocus: boolean;
  tasks: CalendarTask[];
  progress: ProgressSummary;
}

export interface MonthResponse {
  year: number;
  month: number;
  startDate: string;
  endDate: string;
  days: MonthDay[];
  progress: ProgressSummary;
}

export interface PlannerStatistics {
  from: string;
  to: string;
  progress: ProgressSummary & { incomplete?: number };
  byCategory: CategoryStatistic[];
}

export interface CategoryStatistic {
  categoryId: string | null;
  progress: ProgressSummary & { incomplete?: number };
}

export interface ListTasksQuery {
  plannedDate?: string;
  from?: string;
  to?: string;
  categoryId?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  q?: string;
  limit?: number;
  offset?: number;
}

export interface CreateTaskPayload {
  title: string;
  description?: string | null;
  plannedDate: string;
  categoryId?: string | null;
  priority?: TaskPriority;
  status?: TaskStatus;
  dueAt?: string | null;
  startTime?: string | null;
  endTime?: string | null;
}

export interface UpdateTaskPayload {
  title?: string;
  description?: string | null;
  plannedDate?: string;
  categoryId?: string | null;
  priority?: TaskPriority;
  status?: TaskStatus;
  dueAt?: string | null;
  startTime?: string | null;
  endTime?: string | null;
}

export interface UpsertDailyPlanPayload {
  mainFocus?: string | null;
  dailyNote?: string | null;
  reflection?: string | null;
}

export interface CreateCategoryPayload {
  name: string;
  color?: string;
  icon?: string | null;
}

export interface UpdateCategoryPayload {
  name?: string;
  color?: string;
  icon?: string | null;
}

export interface CreateRecurrencePayload {
  taskId: string;
  frequency: Frequency;
  repeatInterval?: number;
  daysOfWeek?: number[] | null;
  endDate?: string | null;
  timezone?: string;
}

export interface UpdateRecurrencePayload {
  frequency?: Frequency;
  repeatInterval?: number;
  daysOfWeek?: number[] | null;
  endDate?: string | null;
  timezone?: string;
  isActive?: boolean;
}

export interface CreateReminderPayload {
  taskId: string;
  remindAt: string;
  channel?: 'IN_APP';
}

export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Ho_Chi_Minh';
  } catch {
    return 'Asia/Ho_Chi_Minh';
  }
}

export async function listTasks(query: ListTasksQuery = {}, signal?: AbortSignal): Promise<PlannerTask[]> {
  const { data } = await authenticatedApi.get<ResponseBody<PlannerTask[]>>('/planner/tasks', {
    params: query,
    signal,
  });
  return data.data;
}

export async function createTask(payload: CreateTaskPayload, timezone = getBrowserTimezone()): Promise<PlannerTask> {
  const { data } = await authenticatedApi.post<ResponseBody<PlannerTask>>('/planner/tasks', payload, {
    params: { timezone },
  });
  return data.data;
}

export async function getTaskDetail(id: string, signal?: AbortSignal): Promise<PlannerTaskDetail> {
  const [taskRes, subtasks, allReminders] = await Promise.all([
    authenticatedApi.get<ResponseBody<PlannerTask>>(`/planner/tasks/${id}`, { signal }),
    listSubtasks(id, signal).catch(() => [] as Subtask[]),
    listReminders(signal).catch(() => [] as Reminder[]),
  ]);
  const task = taskRes.data.data;
  const recurrence = task.recurrenceId
    ? await getRecurrence(task.recurrenceId, signal).catch(() => null)
    : null;
  return {
    ...task,
    subtasks: Array.isArray(subtasks) ? subtasks : [],
    recurrence,
    reminders: Array.isArray(allReminders) ? allReminders.filter((r) => r.taskId === id) : [],
  };
}

export async function updateTask(id: string, payload: UpdateTaskPayload): Promise<PlannerTask> {
  const { data } = await authenticatedApi.patch<ResponseBody<PlannerTask>>(`/planner/tasks/${id}`, payload);
  return data.data;
}

export async function updateTaskStatus(id: string, status: TaskStatus): Promise<PlannerTask> {
  const { data } = await authenticatedApi.patch<ResponseBody<PlannerTask>>(`/planner/tasks/${id}/status`, { status });
  return data.data;
}

export async function moveTask(id: string, plannedDate: string): Promise<PlannerTask> {
  const { data } = await authenticatedApi.patch<ResponseBody<PlannerTask>>(`/planner/tasks/${id}/move`, { plannedDate });
  return data.data;
}

export async function duplicateTask(id: string, plannedDate?: string): Promise<PlannerTask> {
  const { data } = await authenticatedApi.post<ResponseBody<PlannerTask>>(
    `/planner/tasks/${id}/duplicate`,
    plannedDate ? { plannedDate } : {},
  );
  return data.data;
}

export async function reorderTasks(plannedDate: string, ids: string[]): Promise<PlannerTask[]> {
  const { data } = await authenticatedApi.patch<ResponseBody<PlannerTask[]>>('/planner/tasks/reorder', {
    plannedDate,
    ids,
  });
  return data.data;
}

export async function deleteTask(id: string): Promise<{ deleted: true; id: string }> {
  const { data } = await authenticatedApi.delete<ResponseBody<{ deleted: true; id: string }>>(`/planner/tasks/${id}`);
  return data.data;
}

export async function getTodayPlan(timezone = getBrowserTimezone(), signal?: AbortSignal): Promise<TodayResponse> {
  const { data } = await authenticatedApi.get<ResponseBody<TodayResponse>>('/planner/today', {
    params: { timezone },
    signal,
  });
  return data.data;
}

export async function getDayPlan(date: string, signal?: AbortSignal): Promise<DayResponse> {
  const { data } = await authenticatedApi.get<ResponseBody<DayResponse>>('/planner/day', {
    params: { date },
    signal,
  });
  return data.data;
}

export async function getWeekPlan(date: string, signal?: AbortSignal): Promise<WeekResponse> {
  const { data } = await authenticatedApi.get<ResponseBody<WeekResponse>>('/planner/week', {
    params: { date },
    signal,
  });
  return data.data;
}

export async function getMonthPlan(
  year: number,
  month: number,
  includeAdjacent = true,
  signal?: AbortSignal,
): Promise<MonthResponse> {
  const { data } = await authenticatedApi.get<ResponseBody<MonthResponse>>('/planner/month', {
    params: { year, month, includeAdjacent: includeAdjacent ? 'true' : 'false' },
    signal,
  });
  return data.data;
}

export async function upsertDailyPlan(date: string, payload: UpsertDailyPlanPayload): Promise<DailyPlan> {
  const { data } = await authenticatedApi.put<ResponseBody<DailyPlan>>(`/planner/daily-plans/${date}`, payload);
  return data.data;
}

export async function getPlannerStatistics(from: string, to: string, signal?: AbortSignal): Promise<PlannerStatistics> {
  const { data } = await authenticatedApi.get<ResponseBody<PlannerStatistics>>('/planner/statistics', {
    params: { from, to },
    signal,
  });
  return data.data;
}

export async function listCategories(signal?: AbortSignal): Promise<PlannerCategory[]> {
  const { data } = await authenticatedApi.get<ResponseBody<PlannerCategory[]>>('/planner/categories', { signal });
  return data.data;
}

export async function createCategory(payload: CreateCategoryPayload): Promise<PlannerCategory> {
  const { data } = await authenticatedApi.post<ResponseBody<PlannerCategory>>('/planner/categories', payload);
  return data.data;
}

export async function getCategory(id: string, signal?: AbortSignal): Promise<PlannerCategory> {
  const { data } = await authenticatedApi.get<ResponseBody<PlannerCategory>>(`/planner/categories/${id}`, { signal });
  return data.data;
}

export async function updateCategory(id: string, payload: UpdateCategoryPayload): Promise<PlannerCategory> {
  const { data } = await authenticatedApi.patch<ResponseBody<PlannerCategory>>(`/planner/categories/${id}`, payload);
  return data.data;
}

export async function reorderCategories(ids: string[]): Promise<PlannerCategory[]> {
  const { data } = await authenticatedApi.patch<ResponseBody<PlannerCategory[]>>('/planner/categories/reorder', { ids });
  return data.data;
}

export async function getCategoryStatistics(signal?: AbortSignal): Promise<CategoryStatistic[]> {
  const { data } = await authenticatedApi.get<ResponseBody<CategoryStatistic[]>>('/planner/categories/statistics', {
    signal,
  });
  return data.data;
}

export async function deleteCategory(id: string): Promise<{ deleted: true; id: string }> {
  const { data } = await authenticatedApi.delete<ResponseBody<{ deleted: true; id: string }>>(
    `/planner/categories/${id}`,
  );
  return data.data;
}

export async function listSubtasks(taskId: string, signal?: AbortSignal): Promise<Subtask[]> {
  const { data } = await authenticatedApi.get<ResponseBody<Subtask[]>>(`/planner/tasks/${taskId}/subtasks`, { signal });
  return data.data;
}

export async function createSubtask(taskId: string, title: string): Promise<Subtask> {
  const { data } = await authenticatedApi.post<ResponseBody<Subtask>>(`/planner/tasks/${taskId}/subtasks`, { title });
  return data.data;
}

export async function reorderSubtasks(taskId: string, ids: string[]): Promise<Subtask[]> {
  const { data } = await authenticatedApi.patch<ResponseBody<Subtask[]>>(`/planner/tasks/${taskId}/subtasks/reorder`, {
    ids,
  });
  return data.data;
}

export async function updateSubtask(
  id: string,
  payload: { title?: string; isCompleted?: boolean },
): Promise<Subtask> {
  const { data } = await authenticatedApi.patch<ResponseBody<Subtask>>(`/planner/subtasks/${id}`, payload);
  return data.data;
}

export async function deleteSubtask(id: string): Promise<{ deleted: true; id: string }> {
  const { data } = await authenticatedApi.delete<ResponseBody<{ deleted: true; id: string }>>(`/planner/subtasks/${id}`);
  return data.data;
}

export async function listRecurrences(signal?: AbortSignal): Promise<Recurrence[]> {
  const { data } = await authenticatedApi.get<ResponseBody<Recurrence[]>>('/planner/recurrences', { signal });
  return data.data;
}

export async function createRecurrence(payload: CreateRecurrencePayload): Promise<Recurrence> {
  const { data } = await authenticatedApi.post<ResponseBody<Recurrence>>('/planner/recurrences', {
    ...payload,
    timezone: payload.timezone ?? getBrowserTimezone(),
  });
  return data.data;
}

export async function getRecurrence(id: string, signal?: AbortSignal): Promise<Recurrence> {
  const { data } = await authenticatedApi.get<ResponseBody<Recurrence>>(`/planner/recurrences/${id}`, { signal });
  return data.data;
}

export async function updateRecurrence(id: string, payload: UpdateRecurrencePayload): Promise<Recurrence> {
  const { data } = await authenticatedApi.patch<ResponseBody<Recurrence>>(`/planner/recurrences/${id}`, payload);
  return data.data;
}

export async function deleteRecurrence(id: string): Promise<{ deleted: true; id: string }> {
  const { data } = await authenticatedApi.delete<ResponseBody<{ deleted: true; id: string }>>(
    `/planner/recurrences/${id}`,
  );
  return data.data;
}

export async function listReminders(signal?: AbortSignal): Promise<Reminder[]> {
  const { data } = await authenticatedApi.get<ResponseBody<Reminder[]>>('/planner/reminders', { signal });
  return data.data;
}

export async function createReminder(payload: CreateReminderPayload): Promise<Reminder> {
  const { data } = await authenticatedApi.post<ResponseBody<Reminder>>('/planner/reminders', {
    ...payload,
    channel: 'IN_APP',
  });
  return data.data;
}

export async function updateReminder(id: string, remindAt: string): Promise<Reminder> {
  const { data } = await authenticatedApi.patch<ResponseBody<Reminder>>(`/planner/reminders/${id}`, { remindAt });
  return data.data;
}

export async function deleteReminder(id: string): Promise<{ deleted: true; id: string }> {
  const { data } = await authenticatedApi.delete<ResponseBody<{ deleted: true; id: string }>>(`/planner/reminders/${id}`);
  return data.data;
}
