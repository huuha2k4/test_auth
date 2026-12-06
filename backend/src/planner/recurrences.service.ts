import { BadRequestException, Injectable } from '@nestjs/common';
import { addDays, defaultTimezone, localDate } from './planner-calendar';
import { CreateRecurrenceDto, PageQuery, UpdateRecurrenceDto } from './planner.dto';
import { nextOccurrence, Rule } from './recurrence-calendar';
import { RecurrencesRepository } from './recurrences.repository';
import { Frequency } from './planner.types';

const occurrencesPerRule = 10;

function validate(rule: Rule) {
  if (rule.daysOfWeek?.length && rule.frequency !== Frequency.WEEKLY) {
    throw new BadRequestException('Chỉ lịch lặp theo tuần hỗ trợ chọn thứ.');
  }
  if (rule.endDate && rule.endDate < rule.anchorDate) {
    throw new BadRequestException('Ngày kết thúc không được trước ngày gốc.');
  }
}

@Injectable()
export class RecurrencesService {
  constructor(private readonly repository: RecurrencesRepository) {}

  list(owner: string, query: PageQuery) { return this.repository.list(owner, query); }
  find(owner: string, id: string) { return this.repository.find(owner, id); }
  remove(owner: string, id: string) { return this.repository.remove(owner, id); }

  create(owner: string, input: CreateRecurrenceDto) {
    return this.repository.create(owner, input.taskId, (anchorDate) => {
      const rule = {
        anchorDate, frequency: input.frequency, repeatInterval: input.repeatInterval ?? 1,
        daysOfWeek: input.daysOfWeek ?? null, endDate: input.endDate ?? null, timezone: input.timezone ?? defaultTimezone,
      };
      validate(rule);
      return { ...rule, isActive: true, nextDate: nextOccurrence(rule, anchorDate) };
    });
  }

  update(owner: string, id: string, input: UpdateRecurrenceDto, now = new Date()) {
    return this.repository.update(owner, id, (current) => {
      const frequency = input.frequency ?? current.frequency;
      const rule = {
        anchorDate: current.anchorDate, frequency, repeatInterval: input.repeatInterval ?? current.repeatInterval,
        daysOfWeek: input.daysOfWeek !== undefined ? input.daysOfWeek
          : frequency === Frequency.WEEKLY ? current.daysOfWeek : null,
        endDate: input.endDate === undefined ? current.endDate : input.endDate,
        timezone: input.timezone ?? current.timezone,
      };
      validate(rule);
      const changed = rule.frequency !== current.frequency || rule.repeatInterval !== current.repeatInterval ||
        rule.endDate !== current.endDate || rule.timezone !== current.timezone ||
        String([...(rule.daysOfWeek ?? [])].sort()) !== String([...(current.daysOfWeek ?? [])].sort());
      return {
        ...rule, isActive: input.isActive ?? current.isActive,
        nextDate: changed ? nextOccurrence(rule, localDate(now, rule.timezone)) : current.nextDate,
      };
    });
  }

  due(now: Date) { return this.repository.due(now, 10); }

  generate(owner: string, id: string, now: Date) {
    return this.repository.generate(owner, id, now, (current) => {
      const today = localDate(now, current.timezone);
      const dates: string[] = [];
      let date = current.nextDate;
      // Resume from the persisted cursor; advance in the same transaction as the inserts.
      while (date && date <= today && dates.length < occurrencesPerRule) {
        if (current.endDate && date > current.endDate) {
          date = null;
          break;
        }
        if (date > current.anchorDate) dates.push(date);
        date = nextOccurrence(current, addDays(date, 1));
      }
      return { dates, nextDate: date };
    });
  }
}
