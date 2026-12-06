import { BadRequestException, Injectable } from '@nestjs/common';
import { localDate, requireRange } from './planner-calendar';
import { CreateTaskDto, TaskQuery, UpdateTaskDto } from './planner.dto';
import { TasksRepository } from './tasks.repository';

function timeOrder(start?: string | null, end?: string | null) {
  if (!start || !end) return;
  const micros = (time: string) => {
    const [hours, minutes, seconds = '0'] = time.split(':');
    return (Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1_000_000;
  };
  if (micros(start) > micros(end)) throw new BadRequestException('Giờ kết thúc phải bằng hoặc sau giờ bắt đầu.');
}

@Injectable()
export class TasksService {
  constructor(private readonly tasks: TasksRepository) {}

  list(userId: string, query: TaskQuery) {
    if (query.from !== undefined || query.to !== undefined) requireRange(query.from ?? '', query.to ?? '');
    return this.tasks.list(userId, query, new Date());
  }

  find(userId: string, id: string) {
    return this.tasks.find(userId, id, new Date());
  }

  create(userId: string, data: CreateTaskDto, timezone?: string) {
    timeOrder(data.startTime, data.endTime);
    const now = new Date();
    return this.tasks.create(userId, data, data.plannedDate ?? localDate(now, timezone), now);
  }

  update(userId: string, id: string, data: UpdateTaskDto) {
    return this.tasks.update(userId, id, data, new Date(), (current) =>
      timeOrder(data.startTime === undefined ? current.startTime : data.startTime,
        data.endTime === undefined ? current.endTime : data.endTime));
  }

  remove(userId: string, id: string) {
    return this.tasks.remove(userId, id);
  }

  duplicate(userId: string, id: string, date?: string) {
    return this.tasks.duplicate(userId, id, date, new Date());
  }

  reorder(userId: string, date: string, ids: string[]) {
    return this.tasks.reorder(userId, date, ids);
  }
}
