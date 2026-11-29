import { PrismaClient } from '@prisma/client';

// Prisma Client singleton pattern for Next.js
// Prevents multiple instances in development (hot reload)

const globalForPrisma = global as unknown as {
  prisma?: PrismaClient;
  __claudableSqlitePragmaInit__?: Promise<void>;
};

const shouldLogQueries = process.env.PRISMA_LOG_QUERIES === '1';

export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    log: shouldLogQueries
      ? ['query', 'error', 'warn']
      : process.env.NODE_ENV === 'development'
      ? ['error', 'warn']
      : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

/**
 * Enable SQLite WAL mode & concurrency pragmas once per server process.
 * Dramatically reduces SQLITE_BUSY lock contention during concurrent AI streaming + UI reads.
 */
function configureSqlitePragmas(): Promise<void> {
  if (process.env.NEXT_PHASE === 'phase-production-build') {
    return Promise.resolve();
  }
  const dbUrl = process.env.DATABASE_URL ?? 'file:./data/cc.db';
  if (!dbUrl.startsWith('file:')) {
    return Promise.resolve();
  }

  return (async () => {
    try {
      await prisma.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
      await prisma.$queryRawUnsafe('PRAGMA synchronous = NORMAL;');
      await prisma.$queryRawUnsafe('PRAGMA busy_timeout = 5000;');
      await prisma.$queryRawUnsafe('PRAGMA temp_store = MEMORY;');
    } catch (error) {
      if (process.env.NODE_ENV === 'development') {
        console.warn('[Prisma] Failed to configure SQLite WAL pragmas:', error);
      }
    }
  })();
}

if (!globalForPrisma.__claudableSqlitePragmaInit__) {
  globalForPrisma.__claudableSqlitePragmaInit__ = configureSqlitePragmas();
}

export function ensureDatabaseReady(): Promise<void> {
  return globalForPrisma.__claudableSqlitePragmaInit__ ?? Promise.resolve();
}
