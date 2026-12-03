# CampusSync

Enterprise-grade University Student ERP & Examination Portal built with React, TypeScript, Tailwind CSS, Express.js, Prisma ORM, and **MySQL 8.0+**.

> **Note:** Synthetic demonstration records are used for local evaluation. Do not enter real student data or deploy with demonstration credentials enabled.

---

## Architecture Overview

CampusSync is a modular monolith structured with npm workspaces:

- `packages/shared`: Shared Zod schemas, RBAC role/permission constants, and grading/GPA calculation utilities.
- `apps/api`: Express.js + TypeScript REST API (`/api/v1/*`), Prisma ORM (MySQL 8.0), PDFKit document generation, and MySQL-backed session/CSRF security.
- `apps/web`: React 19 + TypeScript (strict) + Vite + Tailwind CSS institutional UI with TanStack Query, TanStack Table, React Hook Form, and React Router.
- `tests/`: Unit tests (`Vitest`), MySQL integration tests (`Supertest`), and browser E2E tests (`Playwright`).

---

## Prerequisites

- **Node.js** `>= 22.13.0` and **npm** `>= 10.0.0`
- **MySQL Server** `8.0+` running on `localhost:3306` with three schemas:
  - `campussync` (development)
  - `campussync_test` (isolated automated testing)
  - `campussync_shadow` (Prisma migration shadow database)

SQLite is **not** used by the active application or automated test suite.

---

## First-Time Local Setup (Windows & Linux)

1. **Install workspace dependencies:**
   ```bash
   npm install
   ```

2. **Create `.env` from `.env.example`:**
   ```bash
   cp .env.example .env
   ```
   Configure `DATABASE_URL`, `TEST_DATABASE_URL`, `SHADOW_DATABASE_URL`, and a random 32+ character `SESSION_SECRET`. Note that special characters in passwords (such as `@`) must be URL-encoded (e.g., `%40`).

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

4. **Generate Prisma Client, run migrations, and seed demonstration data:**
   ```bash
   npm run db:generate
   npm run db:migrate -- --name init
   npm run db:seed
   ```

5. **Run development servers (API on `:4000`, Web on `:5173`):**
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
| `npm run test:integration` | Run MySQL + Supertest API integration tests against `TEST_DATABASE_URL` |
| `npm run test:e2e` | Run Playwright browser E2E tests |
| `npm run db:generate` | Generate Prisma Client |
| `npm run db:migrate` | Create and apply Prisma migrations |
| `npm run db:migrate:deploy` | Apply pending migrations in production/CI |
| `npm run db:seed` | Seed synthetic institutional dataset into MySQL |

---

## Demonstration Accounts (`DEMO_MODE=true`)

When `DEMO_MODE="true"`, the login screen shows quick-fill buttons for synthetic demonstration accounts (using `DEMO_SEED_PASSWORD` from `.env`, default `CampusDemo123!`). Set `DEMO_MODE="false"` in production.

| Role | Email |
|---|---|
| Administrator | `admin@demo.test` |
| Examination Controller | `examcell@demo.test` |
| Faculty | `faculty@demo.test` |
| Student | `student@demo.test` / `student2@demo.test` |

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
- [Implementation Report](docs/IMPLEMENTATION_REPORT.md)
