import type { Prisma } from '../generated/prisma/client';
import { AiError } from './ai-errors';

export const defaultTitle = 'Cuộc trò chuyện mới';
export const conversationSelect = {
  id: true, title: true, model: true, isPinned: true, createdAt: true, updatedAt: true,
} satisfies Prisma.AiConversationSelect;

export async function ownedConversation(db: Prisma.TransactionClient, userId: string, id: string) {
  const conversation = await db.aiConversation.findUnique({ where: { id, userId }, select: conversationSelect });
  if (!conversation) throw new AiError('AI_NOT_FOUND');
  return conversation;
}

export async function lockConversation(tx: Prisma.TransactionClient, userId: string, id: string) {
  const [row] = await tx.$queryRaw<{ now: Date }[]>`
    WITH locked AS MATERIALIZED (
      SELECT id FROM ai_conversations WHERE id = ${id}::uuid AND user_id = ${userId}::uuid FOR UPDATE
    )
    SELECT date_trunc('milliseconds', clock_timestamp()) AS now FROM locked
  `;
  if (!row) throw new AiError('AI_NOT_FOUND');
  return row.now;
}
