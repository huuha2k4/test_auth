import { BadRequestException, Injectable } from '@nestjs/common';
import { CreateReminderDto, ReminderQuery, UpdateReminderDto } from './planner.dto';
import { ReminderStatus } from './planner.types';
import { RemindersRepository } from './reminders.repository';

@Injectable()
export class RemindersService {
  constructor(private readonly repository: RemindersRepository) {}

  list(owner: string, query: ReminderQuery) {
    if (query.sentAfter && query.status && query.status !== ReminderStatus.SENT) {
      throw new BadRequestException('sentAfter chỉ áp dụng cho nhắc nhở SENT.');
    }
    return this.repository.list(owner, query);
  }

  private requireFuture(remindAt: string) {
    if (Date.parse(remindAt) <= Date.now()) throw new BadRequestException('Thời điểm nhắc phải ở tương lai.');
  }

  create(owner: string, input: CreateReminderDto) {
    this.requireFuture(input.remindAt);
    return this.repository.create(owner, input.taskId, input.remindAt);
  }

  update(owner: string, id: string, input: UpdateReminderDto) {
    this.requireFuture(input.remindAt);
    return this.repository.update(owner, id, input.remindAt);
  }

  cancel(owner: string, id: string) { return this.repository.cancel(owner, id); }
  publishDue(now: Date) { return this.repository.publishDue(now, 50); }
}
