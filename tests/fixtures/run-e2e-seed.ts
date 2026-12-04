process.env.NODE_ENV = 'test';

import { prisma } from '../../apps/api/src/config/prisma.js';
import { seedTestFixtures, truncateTestDatabase } from './seed-test-db.js';

try {
  await truncateTestDatabase(prisma);
  await seedTestFixtures(prisma);
  console.log('Isolated E2E test fixtures prepared in TEST_DATABASE_URL.');
} finally {
  await prisma.$disconnect();
}
