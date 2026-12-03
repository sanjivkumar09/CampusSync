import { PrismaClient } from '@prisma/client';
import { env, resolveDatabaseUrl } from './env.js';

const datasourceUrl = resolveDatabaseUrl();

export const prisma = new PrismaClient({
  datasources: {
    db: { url: datasourceUrl },
  },
  log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

export async function verifyDatabaseConnection(): Promise<void> {
  await prisma.$queryRaw`SELECT 1`;
}
