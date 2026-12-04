import { existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';
import { seedDatabase } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DESIGNATED_DEMO_DATABASES = new Set(['campussync', 'campussync_demo']);

function assertSafeDemoRestore() {
  if (env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_DEPLOYMENT !== 'true') {
    throw new Error('Refusing destructive demonstration restore in institutional production mode.');
  }
  if (!env.DEMO_MODE) {
    throw new Error('db:demo:restore can only run when DEMO_MODE=true.');
  }
  if (!process.argv.includes('--confirm') && process.env.DEMO_RESTORE_CONFIRM !== 'RESTORE_DEMO_DATABASE') {
    throw new Error(
      'Explicit destructive confirmation required: pass --confirm or set DEMO_RESTORE_CONFIRM=RESTORE_DEMO_DATABASE.',
    );
  }

  const dbUrl = new URL(env.DATABASE_URL);
  const dbName = dbUrl.pathname.replace(/^\//, '');
  const designated = process.env.DEMO_DATABASE_NAME || 'campussync';
  if (dbName !== designated && !DESIGNATED_DEMO_DATABASES.has(dbName)) {
    throw new Error(`Refusing restore: database "${dbName}" is not an explicitly designated demonstration schema.`);
  }

  return { dbUrl, dbName };
}

function verifyOrCaptureBackup(dbUrl: URL, dbName: string) {
  const backupDir = path.resolve(__dirname, '../../../../backups');
  const baselineBackup = path.join(backupDir, 'campussync_dev_baseline.sql');

  // If mysqldump is available, write a fresh pre-restore snapshot; otherwise require verified baseline backup
  mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const snapshotPath = path.join(backupDir, `pre_demo_restore_${stamp}.sql`);
  const mysqldumpBin =
    process.platform === 'win32'
      ? 'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysqldump.exe'
      : 'mysqldump';

  if (process.platform !== 'win32' || existsSync(mysqldumpBin)) {
    const dump = spawnSync(
      mysqldumpBin,
      [
        '-h',
        dbUrl.hostname,
        '-P',
        dbUrl.port || '3306',
        '-u',
        dbUrl.username,
        '--single-transaction',
        `--result-file=${snapshotPath}`,
        dbName,
      ],
      { env: { ...process.env, MYSQL_PWD: decodeURIComponent(dbUrl.password) }, encoding: 'utf8' },
    );
    if (dump.status === 0 && existsSync(snapshotPath) && statSync(snapshotPath).size > 0) {
      return snapshotPath;
    }
  }

  if (!existsSync(baselineBackup) || statSync(baselineBackup).size === 0) {
    throw new Error(
      'Backup verification failed: could not capture pre-restore backup and backups/campussync_dev_baseline.sql is missing.',
    );
  }
  return baselineBackup;
}

async function main() {
  const { dbUrl, dbName } = assertSafeDemoRestore();
  const backupPath = verifyOrCaptureBackup(dbUrl, dbName);
  console.log(`Pre-restore backup verified: ${path.basename(backupPath)}`);

  // Dedicated single-purpose connection so session-level FOREIGN_KEY_CHECKS never affects pooled clients
  const dedicatedClient = new PrismaClient({
    datasources: { db: { url: `${env.DATABASE_URL}${env.DATABASE_URL.includes('?') ? '&' : '?'}connection_limit=1` } },
  });

  try {
    await dedicatedClient.$connect();
    await dedicatedClient.$executeRawUnsafe('SET SESSION FOREIGN_KEY_CHECKS = 0');
    const tables = await dedicatedClient.$queryRawUnsafe<Array<{ TABLE_NAME: string }>>(
      "SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND TABLE_NAME <> '_prisma_migrations'",
    );
    for (const t of tables) {
      await dedicatedClient.$executeRawUnsafe(`TRUNCATE TABLE \`${t.TABLE_NAME}\``);
    }
  } finally {
    await dedicatedClient.$executeRawUnsafe('SET SESSION FOREIGN_KEY_CHECKS = 1').catch(() => undefined);
    await dedicatedClient.$disconnect();
  }

  const seedClient = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  try {
    await seedDatabase(seedClient);
    console.log('Demonstration dataset restored cleanly.');
  } finally {
    await seedClient.$disconnect();
  }
}

main().catch((err) => {
  console.error('Demo restore failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
