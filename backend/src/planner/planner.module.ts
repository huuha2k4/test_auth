import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ChecklistsRepository } from './checklists.repository';
import { ChecklistsService } from './checklists.service';
import { PlannerController } from './planner.controller';
import { PlannerScheduler } from './planner.scheduler';
import { PlansRepository } from './plans.repository';
import { PlansService } from './plans.service';
import { RecurrencesRepository } from './recurrences.repository';
import { RecurrencesService } from './recurrences.service';
import { RemindersRepository } from './reminders.repository';
import { RemindersService } from './reminders.service';
import { TasksRepository } from './tasks.repository';
import { TasksService } from './tasks.service';

@Module({
  imports: [PrismaModule],
  controllers: [PlannerController],
  providers: [
    TasksService, TasksRepository, PlansService, PlansRepository, ChecklistsService, ChecklistsRepository,
    RecurrencesService, RecurrencesRepository, RemindersService, RemindersRepository, PlannerScheduler,
  ],
  exports: [TasksService, PlansService],
})
export class PlannerModule {}
