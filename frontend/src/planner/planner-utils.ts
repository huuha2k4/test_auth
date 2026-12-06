import type {
  CalendarTask,
  Frequency,
  PlannerCounts,
  ProgressSummary,
  ReminderStatus,
  TaskPriority,
  TaskStatus,
} from './planner-api';

export type PlannerViewMode = 'day' | 'week' | 'month';

export const STATUS_OPTIONS: Array<{ value: TaskStatus; label: string }> = [
  { value: 'TODO', label: 'Cần làm' },
  { value: 'IN_PROGRESS', label: 'Đang làm' },
  { value: 'DONE', label: 'Hoàn thành' },
  { value: 'CANCELLED', label: 'Đã hủy' },
];

export const PRIORITY_OPTIONS: Array<{ value: TaskPriority; label: string }> = [
  { value: 'LOW', label: 'Thấp' },
  { value: 'MEDIUM', label: 'Trung bình' },
  { value: 'HIGH', label: 'Cao' },
  { value: 'URGENT', label: 'Khẩn cấp' },
];

export const FREQUENCY_OPTIONS: Array<{ value: Frequency; label: string }> = [
  { value: 'DAILY', label: 'Hàng ngày' },
  { value: 'WEEKLY', label: 'Hàng tuần' },
  { value: 'MONTHLY', label: 'Hàng tháng' },
  { value: 'YEARLY', label: 'Hàng năm' },
];

export const WEEKDAY_OPTIONS: Array<{ value: number; short: string; label: string }> = [
  { value: 1, short: 'T2', label: 'Thứ 2' },
  { value: 2, short: 'T3', label: 'Thứ 3' },
  { value: 3, short: 'T4', label: 'Thứ 4' },
  { value: 4, short: 'T5', label: 'Thứ 5' },
  { value: 5, short: 'T6', label: 'Thứ 6' },
  { value: 6, short: 'T7', label: 'Thứ 7' },
  { value: 7, short: 'CN', label: 'Chủ nhật' },
];

export const CATEGORY_COLOR_PRESETS = [
  '#1d63ed',
  '#0f766e',
  '#16a34a',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#db2777',
  '#475569',
];

export const CATEGORY_ICON_PRESETS = [
  { value: 'briefcase', label: 'Công việc' },
  { value: 'book-open', label: 'Học tập' },
  { value: 'heart', label: 'Sức khỏe' },
  { value: 'home', label: 'Gia đình' },
  { value: 'wallet', label: 'Tài chính' },
  { value: 'code', label: 'Lập trình' },
  { value: 'sparkles', label: 'Mục tiêu' },
  { value: 'folder', label: 'Khác' },
];

export function statusLabel(status: TaskStatus): string {
  switch (status) {
    case 'TODO':
      return 'Cần làm';
    case 'IN_PROGRESS':
      return 'Đang làm';
    case 'DONE':
      return 'Hoàn thành';
    case 'CANCELLED':
      return 'Đã hủy';
  }
}

export function priorityLabel(priority: TaskPriority): string {
  switch (priority) {
    case 'LOW':
      return 'Thấp';
    case 'MEDIUM':
      return 'Trung bình';
    case 'HIGH':
      return 'Cao';
    case 'URGENT':
      return 'Khẩn cấp';
  }
}

export function reminderStatusLabel(status: ReminderStatus): string {
  switch (status) {
    case 'PENDING':
      return 'Đã lên lịch';
    case 'SENT':
      return 'Đã gửi';
    case 'FAILED':
      return 'Gửi thất bại';
    case 'CANCELLED':
      return 'Đã hủy';
  }
}

export function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function todayIsoDate(): string {
  return toIsoDate(new Date());
}

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDays(iso: string, delta: number): string {
  const date = parseIsoDate(iso);
  date.setDate(date.getDate() + delta);
  return toIsoDate(date);
}

export function addMonths(iso: string, delta: number): string {
  const date = parseIsoDate(iso);
  const originalDay = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + delta);
  const maxDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(originalDay, maxDay));
  return toIsoDate(date);
}

export function startOfWeekIso(iso: string): string {
  const date = parseIsoDate(iso);
  const day = date.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + diff);
  return toIsoDate(date);
}

export function formatDayHeading(iso: string): string {
  const date = parseIsoDate(iso);
  const weekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'long' }).format(date);
  const formatted = new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${formatted}`;
}

export function formatShortWeekday(iso: string): { weekday: string; dayNumber: string; fullDate: string } {
  const date = parseIsoDate(iso);
  const day = date.getDay();
  const weekday = day === 0 ? 'CN' : `T${day + 1}`;
  const dayNumber = String(date.getDate()).padStart(2, '0');
  const fullDate = `${dayNumber}/${String(date.getMonth() + 1).padStart(2, '0')}`;
  return { weekday, dayNumber, fullDate };
}

export function formatMonthHeading(year: number, month: number): string {
  return `Tháng ${String(month).padStart(2, '0')}, ${year}`;
}

export function formatClock(value: string | null | undefined): string {
  if (!value) return '';
  return value.slice(0, 5);
}

export function formatTimeRange(startTime: string | null, endTime: string | null): string {
  const start = formatClock(startTime);
  const end = formatClock(endTime);
  if (start && end) return `${start} – ${end}`;
  if (start) return start;
  if (end) return `Đến ${end}`;
  return '';
}

export function formatDateTimeLocalValue(isoInstant: string | null): string {
  if (!isoInstant) return '';
  const date = new Date(isoInstant);
  if (Number.isNaN(date.getTime())) return '';
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

export function formatDateTimeLabel(isoInstant: string | null): string {
  if (!isoInstant) return '';
  const date = new Date(isoInstant);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function computeProgress(tasks: CalendarTask[]): ProgressSummary {
  const counts: PlannerCounts = {
    total: 0,
    done: 0,
    inProgress: 0,
    overdue: 0,
    cancelled: 0,
  };
  for (const task of tasks) {
    if (task.status === 'CANCELLED') {
      counts.cancelled += 1;
      continue;
    }
    counts.total += 1;
    if (task.status === 'DONE') counts.done += 1;
    if (task.status === 'IN_PROGRESS') counts.inProgress += 1;
    if (task.overdue) counts.overdue += 1;
  }
  return {
    ...counts,
    completionRate: counts.total > 0 ? Math.round((counts.done / counts.total) * 100) : null,
  };
}

export interface PlannerFilterState {
  q: string;
  categoryId: string;
  status: TaskStatus | 'ALL';
  priority: TaskPriority | 'ALL';
}

export const DEFAULT_FILTERS: PlannerFilterState = {
  q: '',
  categoryId: 'ALL',
  status: 'ALL',
  priority: 'ALL',
};

export function matchesPlannerFilters<T extends CalendarTask>(task: T, filters: PlannerFilterState): boolean {
  if (filters.categoryId !== 'ALL') {
    if (filters.categoryId === 'NONE' && task.categoryId !== null) return false;
    if (filters.categoryId !== 'NONE' && task.categoryId !== filters.categoryId) return false;
  }
  if (filters.status !== 'ALL' && task.status !== filters.status) return false;
  if (filters.priority !== 'ALL' && task.priority !== filters.priority) return false;
  const keyword = filters.q.trim().toLowerCase();
  if (keyword) {
    const inTitle = task.title.toLowerCase().includes(keyword);
    const inCategory = task.category?.name.toLowerCase().includes(keyword) ?? false;
    if (!inTitle && !inCategory) return false;
  }
  return true;
}

export function hasActiveFilters(filters: PlannerFilterState): boolean {
  return (
    filters.q.trim() !== '' ||
    filters.categoryId !== 'ALL' ||
    filters.status !== 'ALL' ||
    filters.priority !== 'ALL'
  );
}
