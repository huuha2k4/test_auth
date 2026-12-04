import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { BookmarksModule } from './bookmarks/bookmarks.module';
import { HealthController } from './common/health.controller';
import { PrismaModule } from './prisma/prisma.module';

@Module({ imports: [PrismaModule, AuthModule, BookmarksModule], controllers: [HealthController] })
export class AppModule {}
