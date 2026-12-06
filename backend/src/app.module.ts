import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { BookmarksModule } from './bookmarks/bookmarks.module';
import { HealthController } from './common/health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { KnowledgeModule } from './knowledge/knowledge.module';
import { AiModule } from './ai/ai.module';
import { PlannerModule } from './planner/planner.module';

@Module({ imports: [PrismaModule, AuthModule, BookmarksModule, KnowledgeModule, AiModule, PlannerModule], controllers: [HealthController] })
export class AppModule {}
