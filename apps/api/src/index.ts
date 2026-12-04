import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma, verifyDatabaseConnection } from './config/prisma.js';
import { log } from './utils/logger.js';

async function cleanupExpiredSessions() {
  try {
    const cutoff = new Date();
    const deleted = await prisma.session.deleteMany({
      where: {
        OR: [{ expiresAt: { lte: cutoff } }, { revokedAt: { lte: new Date(cutoff.getTime() - 24 * 60 * 60 * 1000) } }],
      },
    });
    if (deleted.count > 0) {
      log('info', 'Cleaned up expired sessions', { count: deleted.count });
    }
  } catch (err) {
    log('warn', 'Expired session cleanup skipped', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function main() {
  try {
    await verifyDatabaseConnection();
    log('info', 'MySQL database connection verified');
  } catch (err) {
    log('error', 'Failed to connect to MySQL database on startup. Check DATABASE_URL in .env.', {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  }

  await cleanupExpiredSessions();
  if (env.NODE_ENV === 'production') {
    const unrotatedAdmin = await prisma.user.findFirst({
      where: {
        status: 'ACTIVE',
        mustChangePassword: true,
        roles: { some: { role: { code: 'ADMIN' } } },
        username: env.BOOTSTRAP_ADMIN_USERNAME ?? 'admin',
      },
      select: { username: true },
    });
    if (unrotatedAdmin) {
      log('error', 'Refusing production startup while initial administrator still has mustChangePassword=true. Rotate the initial password locally before public deployment.', {
        username: unrotatedAdmin.username,
      });
      await prisma.$disconnect();
      process.exit(1);
    }
  }
  const cleanupTimer = setInterval(cleanupExpiredSessions, 60 * 60 * 1000);
  cleanupTimer.unref();

  const app = createApp();
  const server = app.listen(env.PORT, env.HOST, () => {
    log('info', `CampusSync API listening on http://${env.HOST}:${env.PORT}`);
  });

  const shutdown = async () => {
    clearInterval(cleanupTimer);
    log('info', 'Shutting down CampusSync API...');
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
