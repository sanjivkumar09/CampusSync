import { UserStatus } from '@prisma/client';
import { pathToFileURL } from 'node:url';
import { ROLES, strongPasswordSchema, usernameSchema } from '@campussync/shared';
import { env } from '../config/env.js';
import { prisma as defaultPrisma } from '../config/prisma.js';
import { hashPassword } from '../utils/password.js';
import { initializeSystemConfig } from './system-init.js';

export interface BootstrapAdminOptions {
  username?: string;
  email?: string;
  fullName?: string;
  password?: string;
  allowLocalWeakPassword?: boolean;
  host?: string;
  nodeEnv?: string;
}

export async function bootstrapInitialAdmin(
  client = defaultPrisma,
  opts?: BootstrapAdminOptions,
): Promise<{ created: boolean; username: string; email: string }> {
  const nodeEnv = opts?.nodeEnv ?? env.NODE_ENV;
  const host = (opts?.host ?? env.HOST).toLowerCase();
  const isLocalHost = host === '127.0.0.1' || host === 'localhost' || host === '::1';
  const allowLocalWeak =
    opts?.allowLocalWeakPassword ?? env.LOCAL_BOOTSTRAP_ADMIN_ENABLED;

  const rawUsername = opts?.username ?? env.BOOTSTRAP_ADMIN_USERNAME ?? 'admin';
  const usernameParsed = usernameSchema.safeParse(rawUsername);
  if (!usernameParsed.success) {
    throw new Error(
      `BOOTSTRAP_ADMIN_USERNAME is invalid: ${usernameParsed.error.issues.map((i) => i.message).join('; ')}`,
    );
  }
  const username = usernameParsed.data;
  const email = (opts?.email ?? env.BOOTSTRAP_ADMIN_EMAIL ?? `${username}@campussync.local`).trim().toLowerCase();
  const fullName = (opts?.fullName ?? env.BOOTSTRAP_ADMIN_NAME ?? 'Administrator').trim();
  const password = opts?.password ?? env.BOOTSTRAP_ADMIN_PASSWORD;

  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error('BOOTSTRAP_ADMIN_EMAIL must be a valid email address.');
  }
  if (!password) {
    throw new Error('BOOTSTRAP_ADMIN_PASSWORD must be provided in local/environment configuration.');
  }

  const meetsStrongPolicy = strongPasswordSchema.safeParse(password).success;
  if (!meetsStrongPolicy) {
    if (nodeEnv === 'production' || !allowLocalWeak || !isLocalHost) {
      throw new Error(
        'Weak initial administrator password is permitted only when LOCAL_BOOTSTRAP_ADMIN_ENABLED=true on a local non-production host.',
      );
    }
  }

  await initializeSystemConfig(client);

  const adminRole = await client.role.findUniqueOrThrow({ where: { code: ROLES.ADMIN } });

  const existingByIdentity = await client.user.findFirst({
    where: { OR: [{ username }, { email }] },
  });
  const existingAdminCount = await client.userRole.count({
    where: { roleId: adminRole.id },
  });

  if (existingByIdentity || existingAdminCount > 0) {
    return { created: false, username: existingByIdentity?.username ?? username, email: existingByIdentity?.email ?? email };
  }

  await client.user.create({
    data: {
      username,
      email,
      fullName,
      passwordHash: hashPassword(password),
      status: UserStatus.ACTIVE,
      mustChangePassword: true,
      roles: { create: { roleId: adminRole.id } },
    },
  });

  return { created: true, username, email };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  bootstrapInitialAdmin(defaultPrisma)
    .then(async (res) => {
      if (res.created) {
        console.log(`Initial administrator "${res.username}" (${res.email}) bootstrapped with mandatory password change.`);
      } else {
        console.log(`Administrator account "${res.username}" already exists; existing credentials preserved.`);
      }
      await defaultPrisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Bootstrap failed:', err instanceof Error ? err.message : err);
      await defaultPrisma.$disconnect();
      process.exit(1);
    });
}
