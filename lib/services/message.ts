/**
 * Message Service - Message processing logic
 */

import { prisma } from '@/lib/db/client';
import type { Message, CreateMessageInput } from '@/types/backend';
import type { Message as PrismaMessage } from '@prisma/client';

const DEBUG_MESSAGES = process.env.CLAUDABLE_DEBUG_MESSAGES === '1';

function mapPrismaMessage(message: PrismaMessage): Message {
  const updatedAt =
    (message as unknown as { updatedAt?: Date }).updatedAt ?? message.createdAt;

  const requestId = (message as any).requestId ?? null;

  return {
    id: message.id,
    projectId: message.projectId,
    conversationId: message.conversationId ?? null,
    sessionId: message.sessionId ?? null,
    role: message.role as Message['role'],
    content: message.content,
    messageType: message.messageType as Message['messageType'],
    metadataJson: message.metadataJson ?? null,
    parentMessageId: message.parentMessageId ?? null,
    cliSource: message.cliSource ?? null,
    commitSha: message.commitSha ?? null,
    createdAt: message.createdAt,
    updatedAt,
    requestId,
  };
}

/**
 * Retrieve project messages (with pagination)
 * order='latest' returns the newest `limit` messages (skipped by `offset` from the end)
 * ordered chronologically ascending for chat display.
 */
export async function getMessagesByProjectId(
  projectId: string,
  limit: number = 50,
  offset: number = 0,
  order: 'asc' | 'latest' = 'asc'
): Promise<Message[]> {
  if (order === 'latest') {
    const messages = await prisma.message.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
      skip: offset,
      take: limit,
    });
    return messages.reverse().map(mapPrismaMessage);
  }

  const messages = await prisma.message.findMany({
    where: { projectId },
    orderBy: { createdAt: 'asc' },
    skip: offset,
    take: limit,
  });

  return messages.map(mapPrismaMessage);
}

/**
 * Create new message
 */
export async function createMessage(input: CreateMessageInput): Promise<Message> {
  const metadataJson = input.metadata ? JSON.stringify(input.metadata) : undefined;
  let lastError: Error | null = null;

  if (DEBUG_MESSAGES) {
    console.log('[MessageService] Creating message:', {
      messageId: input.id,
      projectId: input.projectId,
      role: input.role,
      hasMetadata: !!input.metadata,
      metadataJsonLength: metadataJson ? metadataJson.length : 0,
    });
  }

  // Retry logic with exponential backoff for transient SQLite contention
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const message = await prisma.message.create({
        data: {
          ...(input.id ? { id: input.id } : {}),
          projectId: input.projectId,
          role: input.role,
          messageType: input.messageType,
          content: input.content,
          metadataJson,
          sessionId: input.sessionId,
          conversationId: input.conversationId,
          cliSource: input.cliSource,
          commitSha: input.commitSha,
          requestId: input.requestId,
        },
      });

      return mapPrismaMessage(message);
    } catch (error) {
      lastError = error as Error;
      console.error(`[MessageService] Attempt ${attempt} failed to create message:`, error);

      if (attempt < 3) {
        const delayMs = Math.pow(2, attempt) * 100;
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }
    }
  }

  console.error('[MessageService] All retry attempts failed to create message:', lastError);
  throw lastError || new Error('Failed to create message after 3 attempts');
}

/**
 * Get total count of messages for a project
 */
export async function getMessagesCountByProjectId(projectId: string): Promise<number> {
  const count = await prisma.message.count({
    where: { projectId },
  });

  return count;
}

/**
 * Delete all project messages
 */
export async function deleteMessagesByProjectId(projectId: string, conversationId?: string): Promise<number> {
  const result = await prisma.message.deleteMany({
    where: {
      projectId,
      ...(conversationId ? { conversationId } : {}),
    },
  });
  const scopeLabel = conversationId ? ` (conversation ${conversationId})` : '';
  console.log(`[MessageService] Deleted ${result.count} messages for project: ${projectId}${scopeLabel}`);
  return result.count;
}
