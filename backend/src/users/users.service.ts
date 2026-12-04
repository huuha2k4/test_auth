import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { UsersRepository } from './users.repository';

@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository) {}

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
    return user;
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
