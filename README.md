# CampusSync

Enterprise-grade University Student ERP & Examination Portal built with React, TypeScript, Tailwind CSS, Express.js, Prisma ORM, and **MySQL 8.0+**.

---

## Architecture Overview

CampusSync is a modular monolith structured with npm workspaces:

- `packages/shared`: Shared Zod schemas (including username & credential validation), RBAC role/permission constants, `Asia/Kolkata` academic calendar utilities, and grading/GPA calculations.
- `apps/api`: Express.js + TypeScript REST API (`/api/v1/*`), Prisma ORM (MySQL 8.0), PDFKit document generation, and MySQL-backed session/CSRF security.
- `apps/web`: React 19 + TypeScript (strict) + Vite + Tailwind CSS institutional UI with TanStack Query, TanStack Table, React Hook Form, and React Router.
- `tests/`: Unit tests (`Vitest`), isolated test fixtures (`tests/fixtures`), MySQL integration tests (`Supertest`), and browser E2E tests (`Playwright`).

---

## Prerequisites

- **Node.js** `>= 22.13.0` and **npm** `>= 10.0.0`
- **MySQL Server** `8.0+` running on `localhost:3306` with three schemas:
  - `campussync` (clean operational/development database)
  - `campussync_test` (isolated automated testing)
  - `campussync_shadow` (Prisma migration shadow database)

SQLite is **not** used by the active application or automated test suite.

---

## Clean Installation & First-Time Setup (Windows & Linux)

1. **Install workspace dependencies:**
   ```bash
   npm install
   ```

2. **Create `.env` from `.env.example`:**
   ```bash
   cp .env.example .env
   ```
   Configure `DATABASE_URL`, `TEST_DATABASE_URL`, `SHADOW_DATABASE_URL`, and a unique 32+ character `SESSION_SECRET`. Special characters in MySQL passwords (such as `@`) must be URL-encoded (e.g., `%40`).

3. **Create MySQL schemas and dedicated user:**
   ```sql
   CREATE DATABASE IF NOT EXISTS campussync CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE DATABASE IF NOT EXISTS campussync_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE DATABASE IF NOT EXISTS campussync_shadow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER IF NOT EXISTS 'campussync'@'localhost' IDENTIFIED BY 'YOUR_STRONG_PASSWORD';
   GRANT ALL PRIVILEGES ON campussync.* TO 'campussync'@'localhost';
   GRANT ALL PRIVILEGES ON campussync_test.* TO 'campussync'@'localhost';
   GRANT ALL PRIVILEGES ON campussync_shadow.* TO 'campussync'@'localhost';
   FLUSH PRIVILEGES;
   ```

4. **Build shared package, generate Prisma Client, apply migrations, and initialize system defaults:**
   ```bash
   npm run build --workspace=@campussync/shared
   npm run db:generate
   npm run db:migrate:deploy
   npm run db:init
   ```
   `npm run db:init` initializes only the four system roles (`ADMIN`, `EXAM_CELL`, `FACULTY`, `STUDENT`), RBAC permissions, and configurable system defaults (`institution_name`, attendance policies, and default grading scale). It does **not** create students, faculty, departments, or sample records.

5. **Bootstrap the initial administrator account:**
   Supply administrator bootstrap variables in gitignored `.env` (or pass environment variables directly with a 12+ character strong password):
   ```bash
   BOOTSTRAP_ADMIN_USERNAME="admin" BOOTSTRAP_ADMIN_EMAIL="admin@university.edu" BOOTSTRAP_ADMIN_NAME="Administrator" BOOTSTRAP_ADMIN_PASSWORD="YOUR_STRONG_PASSWORD" npm run db:bootstrap-admin
   ```
   For local-only development setup with an initial temporary password (requiring immediate password change on first login), set `LOCAL_BOOTSTRAP_ADMIN_ENABLED="true"` with `HOST="127.0.0.1"` inside local gitignored `.env`. Public `NODE_ENV="production"` deployments strictly reject weak bootstrap passwords and `LOCAL_BOOTSTRAP_ADMIN_ENABLED="true"`.

6. **Run development servers (API on `:4000`, Web on `:5173`):**
   ```bash
   npm run dev
   ```

---

## Workspace Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Run Express API (`:4000`) and Vite React UI (`:5173`) concurrently |
| `npm run build` | Build `@campussync/shared`, `@campussync/api`, and `@campussync/web` |
| `npm start` | Start compiled API server (`apps/api/dist/index.js`) |
| `npm run lint` | Run ESLint across shared, API, and web TypeScript sources |
| `npm run typecheck` | Run strict `tsc --noEmit` across all workspaces |
| `npm test` | Run unit tests (`tests/unit`) |
| `npm run test:integration` | Run MySQL + Supertest API integration tests against isolated `TEST_DATABASE_URL` |
| `npm run test:e2e` | Run Playwright browser E2E suite against an isolated `campussync_test` server |
| `npm run db:generate` | Generate Prisma Client |
| `npm run db:validate` | Validate Prisma schema |
| `npm run db:migrate` | Create and apply Prisma migrations |
| `npm run db:migrate:deploy` | Apply pending migrations cleanly |
| `npm run db:init` | Initialize essential RBAC roles, permissions, and system configuration defaults |
| `npm run db:bootstrap-admin` | Idempotently create the single initial administrator account |

---

## Authentication

CampusSync supports unified login by **username** or **institutional email**. New users and locally bootstrapped administrators with `mustChangePassword` are automatically routed to `/account/security` to set a strong password before accessing operational modules.

---

## Documentation Index

- [Architecture](docs/ARCHITECTURE.md)
- [Database Schema & ERD](docs/DATABASE.md)
- [REST API Reference](docs/API.md)
- [Security Architecture](docs/SECURITY.md)
- [Testing & Verification](docs/TESTING.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [User Guide](docs/USER_GUIDE.md)
- [Requirements Traceability](docs/REQUIREMENTS_TRACEABILITY.md)
- [Known Limitations](docs/KNOWN_LIMITATIONS.md)
- [Release Checklist](docs/RELEASE_CHECKLIST.md)
- [Final Release Report](docs/FINAL_RELEASE_REPORT.md)
