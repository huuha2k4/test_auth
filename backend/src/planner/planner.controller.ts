import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtGuard } from '../auth/guards/jwt.guard';
import { ChecklistsService } from './checklists.service';
import {
  CreateCategoryDto, CreateRecurrenceDto, CreateReminderDto, CreateSubtaskDto, CreateTaskDto,
  DailyPlanDto, DateQuery, DuplicateTaskDto, MonthQuery, MoveTaskDto, OrderDto, PageQuery, RangeQuery,
  ReminderQuery, StatusDto, TaskOrderDto, TaskQuery, TimezoneQuery, UpdateCategoryDto, UpdateRecurrenceDto,
  UpdateReminderDto, UpdateSubtaskDto, UpdateTaskDto,
} from './planner.dto';
import { PlansService } from './plans.service';
import { RecurrencesService } from './recurrences.service';
import { RemindersService } from './reminders.service';
import { TasksService } from './tasks.service';

type Request = { user: { id: string } };

@ApiTags('Planner')
@ApiBearerAuth()
@UseGuards(JwtGuard)
@Controller('planner')
export class PlannerController {
  constructor(
    private readonly tasks: TasksService,
    private readonly plans: PlansService,
    private readonly checklists: ChecklistsService,
    private readonly recurrences: RecurrencesService,
    private readonly reminders: RemindersService,
  ) {}

  @Get('tasks')
  listTasks(@Req() req: Request, @Query() query: TaskQuery) {
    return this.tasks.list(req.user.id, query);
  }

  @Post('tasks')
  createTask(@Req() req: Request, @Body() input: CreateTaskDto, @Query() query: TimezoneQuery) {
    return this.tasks.create(req.user.id, input, query.timezone);
  }

  @Patch('tasks/reorder')
  reorderTasks(@Req() req: Request, @Body() input: TaskOrderDto) {
    return this.tasks.reorder(req.user.id, input.plannedDate, input.ids);
  }

  @Get('tasks/:id')
  findTask(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.tasks.find(req.user.id, id);
  }

  @Patch('tasks/:id')
  updateTask(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() input: UpdateTaskDto) {
    return this.tasks.update(req.user.id, id, input);
  }

  @Delete('tasks/:id')
  removeTask(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.tasks.remove(req.user.id, id);
  }

  @Patch('tasks/:id/status')
  setTaskStatus(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() input: StatusDto) {
    return this.tasks.update(req.user.id, id, input);
  }

  @Patch('tasks/:id/move')
  moveTask(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() input: MoveTaskDto) {
    return this.tasks.update(req.user.id, id, input);
  }

  @Post('tasks/:id/duplicate')
  duplicateTask(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() input: DuplicateTaskDto) {
    return this.tasks.duplicate(req.user.id, id, input.plannedDate);
  }

  @Get('today')
  today(@Req() req: Request, @Query() query: TimezoneQuery) {
    return this.plans.today(req.user.id, query.timezone);
  }

  @Get('day')
  day(@Req() req: Request, @Query() query: DateQuery) {
    return this.plans.day(req.user.id, query.date);
  }

  @Get('week')
  week(@Req() req: Request, @Query() query: DateQuery) {
    return this.plans.week(req.user.id, query.date);
  }

  @Get('month')
  month(@Req() req: Request, @Query() query: MonthQuery) {
    return this.plans.month(req.user.id, query);
  }

  @Put('daily-plans/:date')
  upsertDailyPlan(@Req() req: Request, @Param('date') date: string, @Body() input: DailyPlanDto) {
    return this.plans.upsert(req.user.id, date, input);
  }

  @Get('statistics')
  statistics(@Req() req: Request, @Query() query: RangeQuery) {
    return this.plans.statistics(req.user.id, query.from, query.to);
  }

  @Get('categories')
  categories(@Req() req: Request) {
    return this.checklists.categories(req.user.id);
  }

  @Post('categories')
  createCategory(@Req() req: Request, @Body() input: CreateCategoryDto) {
    return this.checklists.saveCategory(req.user.id, input);
  }

  @Get('categories/statistics')
  categoryStatistics(@Req() req: Request) {
    return this.plans.categoryStatistics(req.user.id);
  }

  @Patch('categories/reorder')
  reorderCategories(@Req() req: Request, @Body() input: OrderDto) {
    return this.checklists.reorderCategories(req.user.id, input.ids);
  }

  @Get('categories/:id')
  findCategory(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.checklists.category(req.user.id, id);
  }

  @Patch('categories/:id')
  updateCategory(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() input: UpdateCategoryDto) {
    return this.checklists.saveCategory(req.user.id, input, id);
  }

  @Delete('categories/:id')
  removeCategory(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.checklists.removeCategory(req.user.id, id);
  }

  @Get('tasks/:taskId/subtasks')
  subtasks(@Req() req: Request, @Param('taskId', ParseUUIDPipe) taskId: string) {
    return this.checklists.subtasks(req.user.id, taskId);
  }

  @Post('tasks/:taskId/subtasks')
  addSubtask(@Req() req: Request, @Param('taskId', ParseUUIDPipe) taskId: string, @Body() input: CreateSubtaskDto) {
    return this.checklists.addSubtask(req.user.id, taskId, input.title);
  }

  @Patch('tasks/:taskId/subtasks/reorder')
  reorderSubtasks(@Req() req: Request, @Param('taskId', ParseUUIDPipe) taskId: string, @Body() input: OrderDto) {
    return this.checklists.reorderSubtasks(req.user.id, taskId, input.ids);
  }

  @Patch('subtasks/:id')
  updateSubtask(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() input: UpdateSubtaskDto) {
    return this.checklists.updateSubtask(req.user.id, id, input);
  }

  @Delete('subtasks/:id')
  removeSubtask(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.checklists.removeSubtask(req.user.id, id);
  }

  @Get('recurrences')
  listRecurrences(@Req() req: Request, @Query() query: PageQuery) {
    return this.recurrences.list(req.user.id, query);
  }

  @Post('recurrences')
  createRecurrence(@Req() req: Request, @Body() input: CreateRecurrenceDto) {
    return this.recurrences.create(req.user.id, input);
  }

  @Get('recurrences/:id')
  findRecurrence(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.recurrences.find(req.user.id, id);
  }

  @Patch('recurrences/:id')
  updateRecurrence(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() input: UpdateRecurrenceDto) {
    return this.recurrences.update(req.user.id, id, input);
  }

  @Delete('recurrences/:id')
  removeRecurrence(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.recurrences.remove(req.user.id, id);
  }

  @Get('reminders')
  listReminders(@Req() req: Request, @Query() query: ReminderQuery) {
    return this.reminders.list(req.user.id, query);
  }

  @Post('reminders')
  createReminder(@Req() req: Request, @Body() input: CreateReminderDto) {
    return this.reminders.create(req.user.id, input);
  }

  @Patch('reminders/:id')
  updateReminder(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() input: UpdateReminderDto) {
    return this.reminders.update(req.user.id, id, input);
  }

  @Delete('reminders/:id')
  cancelReminder(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.reminders.cancel(req.user.id, id);
  }
}
