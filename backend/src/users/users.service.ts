import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { StorageService } from '../storage/storage.service';
import { ownedAvatarKey } from './avatar-image';
import { UsersRepository } from './users.repository';
import type { UserProfileRow } from './users.repository';

@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository, private readonly storage: StorageService) {}

  findIdByEmail(email: string) {
    return this.users.findIdByEmail(email);
  }

  findCredentialsByEmail(email: string) {
    return this.users.findCredentialsByEmail(email);
  }

  async create(fullName: string, email: string, passwordHash: string) {
    try {
      return await this.users.create(fullName, email, passwordHash);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Email này đã được đăng ký.');
      }
      throw error;
    }
  }

  async profile(id: string) {
    const user = await this.users.findProfile(id);
    if (!user) throw new UnauthorizedException();
    return this.present(user);
  }

  async updateProfile(id: string, fullName: string) {
    return this.present(await this.users.updateName(id, fullName));
  }

  async present({ avatarKey, ...user }: UserProfileRow) {
    const hasAvatar = ownedAvatarKey(user.id, avatarKey);
    const avatarUrl = hasAvatar
      ? await this.storage.presignDownload(avatarKey, 3600).catch(() => null)
      : null;
    return { ...user, hasAvatar, avatarUrl };
  }

  async recordLogin(id: string) {
    try {
      return await this.users.recordLogin(id);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new UnauthorizedException('Email hoặc mật khẩu không đúng.');
      }
      throw error;
    }
  }
}
