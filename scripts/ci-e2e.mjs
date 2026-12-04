import { spawn } from 'node:child_process';

const port = process.env.PORT || '4010';
const baseUrl = process.env.E2E_BASE_URL || `http://127.0.0.1:${port}`;

// Seed isolated test database (campussync_test) via tsx before starting isolated test server
const seedRes = await new Promise((resolve) => {
  const child = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['tsx', 'tests/fixtures/run-e2e-seed.ts'],
    {
      stdio: 'inherit',
      shell: process.platform === 'win32',
      env: { ...process.env, NODE_ENV: 'test' },
    },
  );
  child.on('exit', (code) => resolve(code ?? 1));
});

if (seedRes !== 0) {
  process.exit(Number(seedRes) || 1);
}

const server = spawn(process.execPath, ['apps/api/dist/index.js'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'test',
    HOST: '127.0.0.1',
    PORT: port,
    SERVE_STATIC_WEB: 'true',
    CORS_ORIGIN: baseUrl,
  },
});

async function waitForHealth() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${baseUrl}/api/v1/health`);
      if (res.ok) return;
    } catch {
      // retry until healthy
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`API server did not respond at ${baseUrl}/api/v1/health`);
}

let exitCode = 1;
try {
  await waitForHealth();
  const playwrightBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  exitCode = await new Promise((resolve) => {
    const child = spawn(playwrightBin, ['playwright', 'test', '--reporter=list'], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
      env: { ...process.env, NODE_ENV: 'test', E2E_BASE_URL: baseUrl },
    });
    child.on('exit', (code) => resolve(code ?? 1));
  });
} finally {
  server.kill('SIGTERM');
}

process.exit(exitCode);
