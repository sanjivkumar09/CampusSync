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
  DEMO_MODE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  ALLOW_DEMO_DEPLOYMENT: z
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

if (env.NODE_ENV === 'production') {
  const secretLower = env.SESSION_SECRET.toLowerCase();
  if (UNSAFE_SECRET_PATTERNS.some((p) => secretLower.includes(p))) {
    throw new Error('Unsafe SESSION_SECRET detected in production mode. Set a unique cryptographic secret.');
  }

  const origins = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (origins.length === 0 || origins.includes('*')) {
    throw new Error('CORS_ORIGIN must explicitly list allowed origins (wildcard "*" is forbidden in production).');
  }

  if (env.DEMO_MODE && !env.ALLOW_DEMO_DEPLOYMENT) {
    throw new Error(
      'DEMO_MODE=true is forbidden in production unless ALLOW_DEMO_DEPLOYMENT=true is explicitly set for an isolated presentation instance.',
    );
  }

  if (!env.DEMO_MODE && !env.COOKIE_SECURE) {
    throw new Error(
      'COOKIE_SECURE=1 is mandatory in institutional production mode (DEMO_MODE=false). Serve behind HTTPS.',
    );
  }
}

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
