import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { authSettings } from '../common/settings';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const sessionLifetimeSeconds = 30 * 24 * 60 * 60;
const overlapSeconds = 10;
const refreshFormat = /^([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.(0|[1-9]\d{0,9})\.([a-zA-Z0-9_-]{43})\.([a-zA-Z0-9_-]{43})$/;
const profileFields = { id: true, fullName: true, email: true, createdAt: true, lastLoginAt: true } as const;
type LockedSession = { overlapping: boolean; expiresAtMs: bigint };

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

@Injectable()
export class RefreshSessionsService {
  // Domain-separated signing lets us identify previously issued tokens without storing their plaintext or history.
  private readonly signingKey = createHmac('sha256', authSettings().secret).update('hahome-refresh-v1').digest();

  constructor(private readonly prisma: PrismaService) {}

  private signature(value: string) {
    return createHmac('sha256', this.signingKey).update(value).digest('base64url');
  }

  private mint(sessionId: string, generation: number) {
    const value = `${sessionId}.${generation}.${randomBytes(32).toString('base64url')}`;
    return `${value}.${this.signature(value)}`;
  }

  private parse(token: string | undefined) {
    const match = token && refreshFormat.exec(token);
    if (!match) return null;
    const [, id, generation, nonce, signature] = match;
    const expected = this.signature(`${id}.${generation}.${nonce}`);
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
    return { id, generation: Number(generation), tokenHash: digest(token) };
  }

  async create(userId: string) {
    const id = randomUUID();
    const token = this.mint(id, 0);
    const [created] = await this.prisma.client.$queryRaw<{ expiresAtMs: bigint }[]>`
      INSERT INTO public.auth_sessions (id, user_id, token_hash, expires_at)
      VALUES (${id}::uuid, ${userId}::uuid, ${digest(token)}, clock_timestamp() + (${sessionLifetimeSeconds}::integer * INTERVAL '1 second'))
      RETURNING (EXTRACT(EPOCH FROM expires_at) * 1000)::bigint AS "expiresAtMs"
    `;
    return { id, token, expiresAt: new Date(Number(created.expiresAtMs)) };
  }

  private async locked<T>(id: string, work: (client: Prisma.TransactionClient, active: LockedSession) => Promise<T>) {
    return this.prisma.client.$transaction(async (client) => {
      const [active] = await client.$queryRaw<LockedSession[]>`
        SELECT rotated_at > clock_timestamp() - (${overlapSeconds}::integer * INTERVAL '1 second') AS overlapping,
               (EXTRACT(EPOCH FROM expires_at) * 1000)::bigint AS "expiresAtMs"
        FROM public.auth_sessions
        WHERE id = ${id}::uuid AND revoked_at IS NULL AND expires_at > clock_timestamp()
        FOR UPDATE
      `;
      return active ? work(client, active) : null;
    }, { maxWait: 5000, timeout: 10_000 });
  }

  private markRevoked(db: Prisma.TransactionClient, sessionId: string) {
    return db.$executeRaw`UPDATE public.auth_sessions SET revoked_at = clock_timestamp() WHERE id = ${sessionId}::uuid`;
  }

  async rotate(token: string | undefined) {
    const presented = this.parse(token);
    if (!presented) throw new UnauthorizedException();

    const result = await this.locked(presented.id, async (db, active) => {
      const row = await db.authSession.findUnique({
        where: { id: presented.id },
        include: { user: { select: profileFields } },
      });
      if (!row || presented.generation > row.generation) return null;

      if (presented.generation < row.generation) {
        // Concurrent requests may carry the previous cookie before the browser processes Set-Cookie.
        if (presented.generation === row.generation - 1 && active.overlapping) {
          return 'overlap' as const;
        }
        await this.markRevoked(db, row.id);
        return null;
      }
      if (presented.tokenHash !== row.tokenHash) return null;

      const generation = row.generation + 1;
      const next = this.mint(row.id, generation);
      await db.$executeRaw`
        UPDATE public.auth_sessions
        SET generation = ${generation}::integer, token_hash = ${digest(next)}, rotated_at = clock_timestamp()
        WHERE id = ${row.id}::uuid
      `;
      return { id: row.id, token: next, expiresAt: new Date(Number(active.expiresAtMs)), user: row.user };
    });

    if (result === 'overlap') throw new ConflictException('Phiên đăng nhập đang được làm mới.');
    if (!result) throw new UnauthorizedException();
    return result;
  }

  async revoke(token: string | undefined) {
    const presented = this.parse(token);
    if (!presented) return;
    await this.locked(presented.id, async (db) => {
      const row = await db.authSession.findUnique({ where: { id: presented.id } });
      if (!row || row.revokedAt || presented.generation > row.generation) return;
      if (presented.generation === row.generation && presented.tokenHash !== row.tokenHash) return;
      await this.markRevoked(db, row.id);
    });
  }

  async isActive(id: string, userId: string) {
    const rows = await this.prisma.client.$queryRaw<{ id: string }[]>`
      SELECT id FROM public.auth_sessions
      WHERE id = ${id}::uuid AND user_id = ${userId}::uuid
        AND revoked_at IS NULL AND expires_at > clock_timestamp()
    `;
    return rows.length === 1;
  }
}
