import { UserStatus } from '@prisma/client';
import { ROLES } from '@campussync/shared';
import { prisma } from '../config/prisma.js';
import { hashPassword } from '../utils/password.js';
import { seedCoreRbacAndDefaults } from './seed.js';

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const fullName = process.env.ADMIN_NAME?.trim() || 'University Administrator';
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error('ADMIN_EMAIL environment variable must be a valid institutional email address.');
  }
  if (!password || password.length < 14 || password === 'CampusDemo123!') {
    throw new Error(
      'ADMIN_PASSWORD must be at least 14 characters and must not use any shared demonstration password.',
    );
  }

  await seedCoreRbacAndDefaults(prisma);

  const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: ROLES.ADMIN } });
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`Administrator account ${email} already exists; existing credentials preserved.`);
    return;
  }

  await prisma.user.create({
    data: {
      email,
      fullName,
      passwordHash: hashPassword(password),
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
      roles: { create: { roleId: adminRole.id } },
    },
  });

  console.log(`Production administrator ${email} bootstrapped successfully.`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error('Bootstrap failed:', err.message);
    await prisma.$disconnect();
    process.exit(1);
  });
