# CampusSync — Deployment & Operations Guide

## 1. Hosting Model

CampusSync requires a Node.js (`>=22.13`) runtime and a MySQL `8.0+` server. GitHub Pages only serves static files and **cannot** run the Express API or MySQL database.

## 2. Production Environment Variables

Set `NODE_ENV=production`, `SERVE_STATIC_WEB=true`, `COOKIE_SECURE=1` (behind HTTPS), `DEMO_MODE=false`, a strong 32+ character `SESSION_SECRET`, and `DATABASE_URL` pointing to your production MySQL instance.

## 3. Native Linux / Ubuntu Deployment

```bash
npm ci
npm run db:generate
npm run build
npm run db:migrate:deploy
npm start
```

Configure Nginx using [deploy/nginx.conf.example](../deploy/nginx.conf.example) with Let's Encrypt TLS certificates, forwarding traffic to `127.0.0.1:4000`. Monitor `/api/v1/health`.

## 4. Docker Compose Deployment

```bash
docker compose up -d --build
```

## 5. MySQL Backup & Restoration

```bash
# Backup
mysqldump -h localhost -u campussync -p --single-transaction --routines campussync > campussync_backup.sql

# Restore to a staging/verification database first
mysql -h localhost -u campussync -p campussync_restore < campussync_backup.sql
```
