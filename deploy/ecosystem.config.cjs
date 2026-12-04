module.exports = {
  apps: [
    {
      name: 'campussync',
      script: 'apps/api/dist/index.js',
      cwd: '/opt/campussync',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '512M',
      env_file: '/opt/campussync/.env',
      env: {
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: '4000',
        SERVE_STATIC_WEB: 'true',
        TRUST_PROXY: 'loopback',
      },
    },
  ],
};
