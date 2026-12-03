import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../../../.env');

if (existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath, override: false });
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  SERVE_STATIC_WEB: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  DATABASE_URL: z.string().startsWith('mysql://', 'DATABASE_URL must be a mysql:// connection string'),
  TEST_DATABASE_URL: z
    .string()
    .startsWith('mysql://', 'TEST_DATABASE_URL must be a mysql:// connection string')
    .optional(),
  SHADOW_DATABASE_URL: z
    .string()
    .startsWith('mysql://', 'SHADOW_DATABASE_URL must be a mysql:// connection string')
    .optional(),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(72).default(8),
  COOKIE_SECURE: z
    .enum(['0', '1', 'true', 'false'])
    .default('0')
    .transform((v) => v === '1' || v === 'true'),
  DEMO_MODE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  DEMO_SEED_PASSWORD: z.string().min(12).optional(),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const formatted = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  throw new Error(`Invalid environment configuration: ${formatted}`);
}

export const env = parsed.data;

export function resolveDatabaseUrl(): string {
  if (env.NODE_ENV !== 'test') {
    return env.DATABASE_URL;
  }

  if (!env.TEST_DATABASE_URL) {
    throw new Error('TEST_DATABASE_URL is required when NODE_ENV=test');
  }

  const devDb = new URL(env.DATABASE_URL).pathname.replace(/^\//, '');
  const testDb = new URL(env.TEST_DATABASE_URL).pathname.replace(/^\//, '');

  if (env.TEST_DATABASE_URL === env.DATABASE_URL || devDb === testDb) {
    throw new Error(
      `Refusing to run tests against development database "${devDb}". Point TEST_DATABASE_URL to an isolated test schema.`,
    );
  }

  if (!testDb.toLowerCase().includes('test')) {
    throw new Error(
      `Safety guard: TEST_DATABASE_URL database name ("${testDb}") must contain "test" to prevent destructive writes.`,
    );
  }

  return env.TEST_DATABASE_URL;
}
