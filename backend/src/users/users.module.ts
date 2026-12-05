import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../prisma/prisma.module';
import { StorageModule } from '../storage/storage.module';
import { AvatarService } from './avatar.service';
import { ProfileController } from './profile.controller';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';

@Module({
  imports: [PrismaModule, StorageModule, JwtModule.register({})],
  controllers: [ProfileController], providers: [UsersRepository, UsersService, AvatarService], exports: [UsersService],
})
export class UsersModule {}
