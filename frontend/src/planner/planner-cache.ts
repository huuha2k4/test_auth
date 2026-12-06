import {
  getBrowserTimezone,
  getDayPlan,
  getMonthPlan,
  getTodayPlan,
  getWeekPlan,
  listCategories,
  updateTaskStatus,
  upsertDailyPlan,
  type DayResponse,
  type MonthResponse,
  type PlannerCategory,
  type PlannerTask,
  type TaskStatus,
  type TodayResponse,
  type UpsertDailyPlanPayload,
  type WeekResponse,
} from './planner-api';
import { computeProgress, startOfWeekIso } from './planner-utils';

interface CacheEntry<T> {
  data: T;
  fetchedAt: number;
  stale: boolean;
}

const DEFAULT_TTL_MS = 45_000;

let activeScope = '';
const cache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();
const statusSequence = new Map<string, number>();
const listeners = new Set<() => void>();
let plannerVersion = 0;

export function ensurePlannerCacheScope(scope: string | null | undefined) {
  const next = scope ?? '';
  if (activeScope !== next) {
    activeScope = next;
    cache.clear();
    inFlight.clear();
    statusSequence.clear();
  }
}

export function clearPlannerCache() {
  activeScope = '';
  cache.clear();
  inFlight.clear();
  statusSequence.clear();
  emitChange();
}

export function subscribePlannerCache(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPlannerVersion(): number {
  return plannerVersion;
}

function emitChange() {
  plannerVersion += 1;
  for (const listener of listeners) {
    listener();
  }
}

function getFresh<T>(key: string, ttlMs = DEFAULT_TTL_MS): T | undefined {
  const entry = cache.get(key) as CacheEntry<T> | undefined;
  if (!entry || entry.stale) return undefined;
  if (Date.now() - entry.fetchedAt > ttlMs) return undefined;
  return entry.data;
}

export function getCached<T>(key: string): T | undefined {
  const entry = cache.get(key) as CacheEntry<T> | undefined;
  return entry?.data;
}

function setCached<T>(key: string, data: T) {
  cache.set(key, { data, fetchedAt: Date.now(), stale: false });
}

async function fetchDeduped<T>(key: string, fetcher: () => Promise<T>, force = false): Promise<T> {
  if (!force) {
    const fresh = getFresh<T>(key);
    if (fresh !== undefined) return fresh;
  }
  const existing = inFlight.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = fetcher()
    .then((result) => {
      setCached(key, result);
      return result;
    })
    .finally(() => {
      if (inFlight.get(key) === promise) {
        inFlight.delete(key);
      }
    });

  inFlight.set(key, promise);
  return promise;
}

export function invalidatePlannerKeys(prefixes: string[], notify = true) {
  for (const [key, entry] of cache.entries()) {
    if (prefixes.some((prefix) => key.startsWith(prefix))) {
      entry.stale = true;
    }
  }
  if (notify) emitChange();
}

export function invalidateAllPlannerViews(notify = true) {
  invalidatePlannerKeys(['today', 'day:', 'week:', 'month:', 'categories'], notify);
}

export function invalidatePlannerForDates(dates: Array<string | null | undefined>, notify = true) {
  const prefixes = new Set<string>(['today']);
  for (const date of dates) {
    if (!date) continue;
    prefixes.add(`day:${date}`);
    prefixes.add(`week:${startOfWeekIso(date)}`);
    prefixes.add(`month:${date.slice(0, 7)}`);
  }
  invalidatePlannerKeys(Array.from(prefixes), notify);
}

export async function loadTodayPlanCached(force = false): Promise<TodayResponse> {
  const tz = getBrowserTimezone();
  return fetchDeduped('today', () => getTodayPlan(tz), force);
}

export async function loadDayPlanCached(date: string, force = false): Promise<DayResponse> {
  return fetchDeduped(`day:${date}`, () => getDayPlan(date), force);
}

export async function loadWeekPlanCached(date: string, force = false): Promise<WeekResponse> {
  const weekKey = `week:${startOfWeekIso(date)}`;
  return fetchDeduped(weekKey, () => getWeekPlan(date), force);
}

export async function loadMonthPlanCached(year: number, month: number, force = false): Promise<MonthResponse> {
  const monthKey = `month:${year}-${String(month).padStart(2, '0')}`;
  return fetchDeduped(monthKey, () => getMonthPlan(year, month, true), force);
}

export async function loadCategoriesCached(force = false): Promise<PlannerCategory[]> {
  return fetchDeduped('categories', () => listCategories(), force);
}

function patchTaskInList(
  tasks: PlannerTask[] | undefined,
  taskId: string,
  updater: (task: PlannerTask) => PlannerTask,
): PlannerTask[] {
  if (!Array.isArray(tasks)) return [];
  let changed = false;
  const next = tasks.map((item) => {
    if (item.id !== taskId) return item;
    changed = true;
    return updater(item);
  });
  return changed ? next : tasks;
}

function applyOptimisticTaskStatus(taskId: string, status: TaskStatus): Array<{ key: string; prev: CacheEntry<unknown> }> {
  const snapshots: Array<{ key: string; prev: CacheEntry<unknown> }> = [];
  const updater = (task: PlannerTask): PlannerTask => ({
    ...task,
    status,
    completedAt: status === 'DONE' ? new Date().toISOString() : null,
  });

  for (const [key, entry] of cache.entries()) {
    if (key === 'today') {
      const todayData = entry.data as TodayResponse;
      const prevTasks = Array.isArray(todayData.tasks) ? todayData.tasks : [];
      const prevOverdue = Array.isArray(todayData.overdue) ? todayData.overdue : [];
      const nextTasks = patchTaskInList(prevTasks, taskId, updater);
      const nextOverdue = Array.isArray(todayData.overdue) ? patchTaskInList(prevOverdue, taskId, updater) : undefined;
      if (nextTasks !== prevTasks || (nextOverdue !== undefined && nextOverdue !== prevOverdue)) {
        snapshots.push({ key, prev: { ...entry } });
        entry.data = {
          ...todayData,
          tasks: nextTasks,
          ...(nextOverdue !== undefined ? { overdue: nextOverdue } : {}),
          progress: computeProgress(nextTasks),
        };
      }
    } else if (key.startsWith('day:')) {
      const dayData = entry.data as DayResponse;
      const nextTasks = patchTaskInList(dayData.tasks, taskId, updater);
      if (nextTasks !== dayData.tasks) {
        snapshots.push({ key, prev: { ...entry } });
        entry.data = {
          ...dayData,
          tasks: nextTasks,
          progress: computeProgress(nextTasks),
        };
      }
    } else if (key.startsWith('week:')) {
      const weekData = entry.data as WeekResponse;
      let changed = false;
      const nextDays = weekData.days.map((day) => {
        const nextTasks = patchTaskInList(day.tasks, taskId, updater);
        if (nextTasks === day.tasks) return day;
        changed = true;
        return {
          ...day,
          tasks: nextTasks,
          progress: computeProgress(nextTasks),
        };
      });
      if (changed) {
        snapshots.push({ key, prev: { ...entry } });
        entry.data = {
          ...weekData,
          days: nextDays,
          progress: computeProgress(nextDays.flatMap((d) => d.tasks)),
        };
      }
    } else if (key.startsWith('month:')) {
      const monthData = entry.data as MonthResponse;
      let changed = false;
      const nextDays = monthData.days.map((day) => {
        let dayChanged = false;
        const nextTasks = day.tasks.map((t) => {
          if (t.id !== taskId) return t;
          dayChanged = true;
          return { ...t, status };
        });
        if (!dayChanged) return day;
        changed = true;
        return {
          ...day,
          tasks: nextTasks,
          progress: computeProgress(nextTasks),
        };
      });
      if (changed) {
        snapshots.push({ key, prev: { ...entry } });
        entry.data = {
          ...monthData,
          days: nextDays,
          progress: computeProgress(nextDays.filter((d) => d.inMonth).flatMap((d) => d.tasks)),
        };
      }
    }
  }

  return snapshots;
}

export async function optimisticUpdateTaskStatus(
  taskId: string,
  status: TaskStatus,
  plannedDate?: string,
): Promise<PlannerTask> {
  const seq = (statusSequence.get(taskId) ?? 0) + 1;
  statusSequence.set(taskId, seq);

  const snapshots = applyOptimisticTaskStatus(taskId, status);
  emitChange();

  try {
    const updated = await updateTaskStatus(taskId, status);
    if (statusSequence.get(taskId) === seq) {
      invalidatePlannerForDates([plannedDate ?? updated.plannedDate], true);
    }
    return updated;
  } catch (error) {
    if (statusSequence.get(taskId) === seq) {
      for (const snap of snapshots) {
        cache.set(snap.key, snap.prev);
      }
      emitChange();
    }
    throw error;
  }
}

export async function saveDailyPlanOptimistic(date: string, payload: UpsertDailyPlanPayload) {
  const saved = await upsertDailyPlan(date, payload);
  const dayKey = `day:${date}`;
  const dayEntry = cache.get(dayKey);
  if (dayEntry) {
    const current = dayEntry.data as DayResponse;
    dayEntry.data = { ...current, dailyPlan: saved };
  }
  const weekKey = `week:${startOfWeekIso(date)}`;
  const weekEntry = cache.get(weekKey);
  if (weekEntry) {
    const current = weekEntry.data as WeekResponse;
    weekEntry.data = {
      ...current,
      days: current.days.map((d) => (d.date === date ? { ...d, dailyPlan: { mainFocus: saved.mainFocus } } : d)),
    };
  }
  const todayEntry = cache.get('today');
  if (todayEntry) {
    const current = todayEntry.data as TodayResponse;
    if (current.date === date) {
      todayEntry.data = { ...current, dailyPlan: saved };
    }
  }
  invalidatePlannerForDates([date], true);
  return saved;
}
