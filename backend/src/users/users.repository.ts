import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export const userProfileFields = {
  id: true,
  fullName: true,
  email: true,
  createdAt: true,
  lastLoginAt: true,
  avatarKey: true,
} satisfies Prisma.UserSelect;

export type UserProfileRow = Prisma.UserGetPayload<{ select: typeof userProfileFields }>;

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
    return this.prisma.client.user.findUnique({ where: { id }, select: userProfileFields });
  }

  create(fullName: string, email: string, passwordHash: string) {
    return this.prisma.client.user.create({
      data: { fullName, email, passwordHash },
      select: { id: true, fullName: true, email: true, createdAt: true, lastLoginAt: true },
    });
  }

  recordLogin(id: string) {
    return this.prisma.client.user.update({
      where: { id },
      data: { lastLoginAt: new Date() },
      select: userProfileFields,
    });
  }

  updateName(id: string, fullName: string) {
    return this.prisma.client.user.update({
      where: { id }, data: { fullName, updatedAt: new Date() }, select: userProfileFields,
    });
  }

  replaceAvatar(id: string, avatarKey: string | null) {
    return this.prisma.client.$transaction(async (tx) => {
      const [previous] = await tx.$queryRaw<{ avatarKey: string | null }[]>`
        SELECT avatar_key AS "avatarKey" FROM public.users WHERE id = ${id}::uuid FOR UPDATE`;
      if (!previous) return null;
      const user = avatarKey === previous.avatarKey
        ? await tx.user.findUniqueOrThrow({ where: { id }, select: userProfileFields })
        : await tx.user.update({ where: { id }, data: { avatarKey, updatedAt: new Date() }, select: userProfileFields });
      return { user, previousKey: previous.avatarKey };
    });
  }
}
