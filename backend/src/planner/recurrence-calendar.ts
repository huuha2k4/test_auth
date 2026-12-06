import { addDays, daysBetween, isDate, monthEnd, weekday, weekStart } from './planner-calendar';
import { Frequency } from './planner.types';

export type Rule = {
  anchorDate: string; frequency: Frequency; repeatInterval: number;
  daysOfWeek: number[] | null; endDate: string | null; timezone: string;
};

export function nextOccurrence(rule: Rule, from: string): string | null {
  const { anchorDate, frequency, repeatInterval, endDate } = rule;
  if (!isDate(from) || !isDate(anchorDate) || repeatInterval < 1) return null;
  // The seed task represents the anchor day, even when it is later moved.
  const lower = from > anchorDate ? from : addDays(anchorDate, 1);
  if (!isDate(lower) || (endDate && lower > endDate)) return null;
  let candidate: string | undefined;

  if (frequency === Frequency.DAILY) {
    const offset = Math.ceil(daysBetween(anchorDate, lower) / repeatInterval) * repeatInterval;
    candidate = addDays(anchorDate, offset);
  } else if (frequency === Frequency.WEEKLY) {
    const week = weekStart(anchorDate);
    const intervalDays = repeatInterval * 7;
    const offset = Math.floor(daysBetween(week, lower) / intervalDays) * intervalDays;
    const selected = rule.daysOfWeek?.length ? [...rule.daysOfWeek].sort((a, b) => a - b) : [weekday(anchorDate)];
    for (const cycle of [offset, offset + intervalDays]) {
      candidate = selected.map((day) => addDays(week, cycle + day - 1)).find((date) => isDate(date) && date >= lower);
      if (candidate) break;
    }
  } else {
    const [year, month, day] = anchorDate.split('-').map(Number);
    const [fromYear, fromMonth] = lower.split('-').map(Number);
    const anchorMonth = year * 12 + month - 1;
    const step = frequency === Frequency.YEARLY ? repeatInterval * 12 : repeatInterval;
    const offset = Math.max(0, Math.floor((fromYear * 12 + fromMonth - 1 - anchorMonth) / step) * step);
    for (const delta of [offset, offset + step]) {
      const target = anchorMonth + delta;
      const y = Math.floor(target / 12);
      const m = target % 12 + 1;
      if (y > 9999) break;
      const last = Number(monthEnd(y, m).slice(-2));
      const date = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
      if (date >= lower) {
        candidate = date;
        break;
      }
    }
  }
  return candidate && isDate(candidate) && (!endDate || candidate <= endDate) ? candidate : null;
}
