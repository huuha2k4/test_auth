import { BadRequestException } from '@nestjs/common';

export const defaultTimezone = 'Asia/Ho_Chi_Minh';
const dayMs = 86_400_000;

export function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '0001-01-01') return false;
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

export function requireDate(value: string) {
  if (!isDate(value)) throw new BadRequestException('Ngày phải có dạng YYYY-MM-DD và tồn tại trên lịch.');
  return value;
}

export function isTimezone(value: unknown): value is string {
  if (typeof value !== 'string' || !/^[A-Za-z][A-Za-z0-9_+/-]{0,99}$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function localDate(now: Date, timezone = defaultTimezone) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const get = (name: string) => parts.find(({ type }) => type === name)!.value;
  return `${get('year').padStart(4, '0')}-${get('month')}-${get('day')}`;
}

export function addDays(date: string, days: number) {
  return new Date(Date.parse(date) + days * dayMs).toISOString().split('T')[0];
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / dayMs);
}

export function weekday(date: string) {
  return new Date(date).getUTCDay() || 7;
}

export function weekStart(date: string) {
  return addDays(date, 1 - weekday(date));
}

export function requireRange(from: string, to: string, limit = 366) {
  if (!isDate(from) || !isDate(to) || from > to || daysBetween(from, to) >= limit) {
    throw new BadRequestException(`Khoảng ngày phải hợp lệ và tối đa ${limit} ngày.`);
  }
}

export function monthStart(year: number, month: number) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
}

export function monthEnd(year: number, month: number) {
  if (year === 9999 && month === 12) return '9999-12-31';
  return addDays(month === 12 ? monthStart(year + 1, 1) : monthStart(year, month + 1), -1);
}

export function completion(total: number, done: number) {
  return total === 0 ? null : Math.round(done * 10_000 / total) / 100;
}
