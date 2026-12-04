import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const publicFields = {
  id: true,
  fullName: true,
  email: true,
  createdAt: true,
  lastLoginAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  findIdByEmail(email: string) {
    return this.prisma.client.user.findUnique({ where: { email }, select: { id: true } });
  }

  findCredentialsByEmail(email: string) {
    return this.prisma.client.user.findUnique({
      where: { email },
      select: { id: true, passwordHash: true },
    });
  }

  findProfile(id: string) {
    return this.prisma.client.user.findUnique({ where: { id }, select: publicFields });
  }

  create(fullName: string, email: string, passwordHash: string) {
    return this.prisma.client.user.create({
      data: { fullName, email, passwordHash },
      select: publicFields,
    });
  }

  recordLogin(id: string) {
    return this.prisma.client.user.update({
      where: { id },
      data: { lastLoginAt: new Date() },
      select: publicFields,
    });
  }
}
