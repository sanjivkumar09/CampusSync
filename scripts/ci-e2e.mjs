import { spawn } from 'node:child_process';

const port = process.env.PORT || '4000';
const baseUrl = process.env.E2E_BASE_URL || `http://127.0.0.1:${port}`;

const server = spawn(process.execPath, ['apps/api/dist/index.js'], {
  stdio: 'inherit',
  env: {
    ...process.env,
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
      env: { ...process.env, E2E_BASE_URL: baseUrl },
    });
    child.on('exit', (code) => resolve(code ?? 1));
  });
} finally {
  server.kill('SIGTERM');
}

process.exit(exitCode);
