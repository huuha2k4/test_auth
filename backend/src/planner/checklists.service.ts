import { Injectable } from '@nestjs/common';
import { ChecklistsRepository } from './checklists.repository';
import { completion } from './planner-calendar';
import { UpdateCategoryDto, UpdateSubtaskDto } from './planner.dto';

@Injectable()
export class ChecklistsService {
  constructor(private readonly repository: ChecklistsRepository) {}

  categories(owner: string) { return this.repository.categories(owner); }
  category(owner: string, id: string) { return this.repository.category(owner, id); }
  saveCategory(owner: string, input: UpdateCategoryDto, id?: string) { return this.repository.saveCategory(owner, input, id); }
  removeCategory(owner: string, id: string) { return this.repository.removeCategory(owner, id); }
  reorderCategories(owner: string, ids: string[]) { return this.repository.reorderCategories(owner, ids); }

  async subtasks(owner: string, taskId: string) {
    const items = await this.repository.subtasks(owner, taskId);
    const done = items.filter((item) => item.isCompleted).length;
    return { items, progress: { total: items.length, done, completionRate: completion(items.length, done) } };
  }

  addSubtask(owner: string, taskId: string, title: string) { return this.repository.addSubtask(owner, taskId, title); }
  updateSubtask(owner: string, id: string, input: UpdateSubtaskDto) { return this.repository.updateSubtask(owner, id, input); }
  removeSubtask(owner: string, id: string) { return this.repository.removeSubtask(owner, id); }
  reorderSubtasks(owner: string, taskId: string, ids: string[]) { return this.repository.reorderSubtasks(owner, taskId, ids); }
}
