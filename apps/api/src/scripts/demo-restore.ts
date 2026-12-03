import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { seedDatabase } from './seed.js';

async function main() {
  if (env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('Refusing destructive demonstration restore in institutional production mode.');
  }
  if (!env.DEMO_MODE) {
    throw new Error('db:demo:restore can only run when DEMO_MODE=true.');
  }

  await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
  const tables = await prisma.$queryRawUnsafe<Array<{ TABLE_NAME: string }>>(
    "SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND TABLE_NAME <> '_prisma_migrations'",
  );
  for (const t of tables) {
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE \`${t.TABLE_NAME}\``);
  }
  await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');

  await seedDatabase(prisma);
  console.log('Demonstration dataset restored cleanly.');
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error('Demo restore failed:', err);
    await prisma.$disconnect();
    process.exit(1);
  });
