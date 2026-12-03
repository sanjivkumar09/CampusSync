import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma, verifyDatabaseConnection } from './config/prisma.js';
import { log } from './utils/logger.js';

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

  const app = createApp();
  const server = app.listen(env.PORT, '0.0.0.0', () => {
    log('info', `CampusSync API listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async () => {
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
