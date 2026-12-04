import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';

/**
 * Executes a Serializable Prisma transaction with bounded retries on MySQL deadlock/write-conflict (P2034).
 */
export async function withSerializableTransaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  maxRetries = 3,
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await prisma.$transaction(fn, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 5000,
        timeout: 10000,
      });
    } catch (err) {
      const isRetryable =
        err instanceof Prisma.PrismaClientKnownRequestError &&
        (err.code === 'P2034' || err.code === 'P2028');
      if (!isRetryable || attempt >= maxRetries) {
        throw err;
      }
      attempt++;
      await new Promise((r) => setTimeout(r, 25 * attempt));
    }
  }
}
