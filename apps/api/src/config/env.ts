import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { strongPasswordSchema } from '@campussync/shared';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../../../.env');

if (existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath, override: false });
}

const UNSAFE_SECRET_PATTERNS = ['replace-with', 'changeme', 'change_me', 'example', 'default-secret'];

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  SERVE_STATIC_WEB: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  TRUST_PROXY: z
    .string()
    .default('false')
    .refine(
      (v) => v === 'false' || v === 'loopback' || (/^\d+$/.test(v) && Number(v) >= 0 && Number(v) <= 5),
      'TRUST_PROXY must be "false", "loopback", or a hop count (0-5)',
    ),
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
  LOCAL_BOOTSTRAP_ADMIN_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  BOOTSTRAP_ADMIN_USERNAME: z.string().trim().min(3).max(64).optional(),
  BOOTSTRAP_ADMIN_EMAIL: z.string().trim().email().optional(),
  BOOTSTRAP_ADMIN_NAME: z.string().trim().min(2).max(150).optional(),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().min(1).max(128).optional(),
});

export function validateProductionEnv(config: z.infer<typeof envSchema>): void {
  if (config.NODE_ENV !== 'production') return;

  const secretLower = config.SESSION_SECRET.toLowerCase();
  if (UNSAFE_SECRET_PATTERNS.some((p) => secretLower.includes(p))) {
    throw new Error('Unsafe SESSION_SECRET detected in production mode. Set a unique cryptographic secret.');
  }

  const origins = config.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (origins.length === 0 || origins.includes('*')) {
    throw new Error('CORS_ORIGIN must explicitly list allowed origins (wildcard "*" is forbidden in production).');
  }

  if (!config.COOKIE_SECURE) {
    throw new Error('COOKIE_SECURE=1 is mandatory in production mode. Serve behind HTTPS.');
  }

  if (config.LOCAL_BOOTSTRAP_ADMIN_ENABLED) {
    throw new Error('LOCAL_BOOTSTRAP_ADMIN_ENABLED=true is forbidden in production deployments.');
  }

  if (config.BOOTSTRAP_ADMIN_PASSWORD && !strongPasswordSchema.safeParse(config.BOOTSTRAP_ADMIN_PASSWORD).success) {
    throw new Error(
      'Weak BOOTSTRAP_ADMIN_PASSWORD is forbidden in production deployments. Rotate credentials and unset weak passwords.',
    );
  }
}

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const formatted = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  throw new Error(`Invalid environment configuration: ${formatted}`);
}

export const env = parsed.data;
validateProductionEnv(env);

export function resolveTrustProxy(): boolean | string | number {
  if (env.TRUST_PROXY === 'false') return false;
  if (env.TRUST_PROXY === 'loopback') return 'loopback';
  return Number(env.TRUST_PROXY);
}

export function resolveDatabaseUrl(): string {
  if (env.NODE_ENV !== 'test') {
    return env.DATABASE_URL;
  }
  if (!env.TEST_DATABASE_URL) {
    throw new Error('TEST_DATABASE_URL must be configured when running test suites.');
  }
  const dbName = new URL(env.TEST_DATABASE_URL).pathname.replace(/^\//, '');
  if (!dbName.toLowerCase().includes('test')) {
    throw new Error(
      `Refusing to run test suite against non-test database "${dbName}". Point TEST_DATABASE_URL to campussync_test.`,
    );
  }
  return env.TEST_DATABASE_URL;
}
