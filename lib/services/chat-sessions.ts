import { prisma } from '@/lib/db/client';

export async function getActiveSession(projectId: string) {
  const session = await prisma.session.findFirst({
    where: {
      projectId,
      status: { in: ['active', 'running'] },
    },
    orderBy: { createdAt: 'desc' },
  });

  return session;
}

export async function getSessionById(projectId: string, sessionId: string) {
  return prisma.session.findFirst({
    where: {
      projectId,
      id: sessionId,
    },
  });
}

// Gemini and OpenCode keep one resumable conversation per project and model in the sessions table.
// Rows are stored as ended so the active-session polling in the chat ignores them.
// Conversations are kept per model because both CLIs resume a conversation on its last model
// when no model is passed, so switching back to the default model would not take effect.
export async function getCliSessionId(projectId: string, cliType: string, modelName: string): Promise<string | null> {
  const session = await prisma.session.findFirst({
    where: { projectId, cliType, modelName },
    orderBy: { createdAt: 'desc' },
  });
  return session?.sessionId ?? null;
}

export async function saveCliSessionId(
  projectId: string,
  cliType: string,
  sessionId: string,
  modelName: string,
): Promise<void> {
  await prisma.$transaction([
    prisma.session.deleteMany({ where: { projectId, cliType, modelName } }),
    prisma.session.create({
      data: {
        projectId,
        cliType,
        sessionId,
        modelName,
        sessionType: 'chat',
        status: 'ended',
        endedAt: new Date(),
      },
    }),
  ]);
}

export async function clearCliSessionId(projectId: string, cliType: string, modelName: string): Promise<void> {
  await prisma.session.deleteMany({ where: { projectId, cliType, modelName } });
}
