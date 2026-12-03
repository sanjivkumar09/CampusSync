# CampusSync — Testing & Verification Report

## 1. Test Suites

- **Unit Tests (`tests/unit/shared.test.ts`):** Vitest tests covering grade calculation (`computeGrade`), weighted SGPA/CGPA (`computeWeightedGpa`), ISO date/time validation, login/password Zod schemas, and `scrypt` salted password hashing/verification.
- **MySQL Integration & Security Tests (`tests/integration/erp.integration.test.ts`):** Vitest + Supertest suite against `TEST_DATABASE_URL` (`campussync_test`), protected by `resolveDatabaseUrl()` so tests refuse to execute against development or non-test schemas.
- **Browser E2E Tests (`tests/e2e/campus.e2e.spec.ts`):** Playwright suite configured for `1440x900` (desktop) and `390x844` (mobile) viewports.

## 2. Actual Executed Results

| Check | Command | Result | Notes |
|---|---|---|---|
| Baseline Prototype (Pre-migration) | `node --test test.mjs` | **14 / 14 passed** | Executed in Phase 1 before removing legacy prototype |
| Prisma Validate & Generate | `npm run db:validate && npm run db:generate` | **Passed** | Prisma Client `6.19.3` |
| MySQL Migration & Deploy | `npm run db:migrate`, `db:migrate:deploy` | **Passed** | Applied `20261203163348_init` to `campussync` & `campussync_test` |
| MySQL Seed | `npm run db:seed` | **Passed** | Seeded 3 depts, 4 programs, 18 subjects, 10 faculty, 60 students |
| ESLint | `npm run lint` | **Passed (0 errors)** | Executed across `shared`, `api`, `web` |
| TypeScript Strict Check | `npm run typecheck` | **Passed (0 errors)** | Executed across all 3 workspaces |
| Unit Tests | `npm test` | **5 / 5 passed** | Executed with Vitest `3.2.7` |
| MySQL Integration & Security | `npm run test:integration` | **6 / 6 passed** | Executed against `campussync_test` |
| Production Build | `npm run build` | **Passed** | Shared + API (`tsc`) + Web (`tsc && vite build`) |
