# CampusSync — Testing & Verification Report

## 1. Test Suites

- **Unit Tests (`tests/unit/shared.test.ts`):** Vitest tests covering grade calculation (`computeGrade`), weighted SGPA/CGPA (`computeWeightedGpa`), ISO date/time validation, login/password Zod schemas, and `scrypt` salted password hashing/verification.
- **MySQL Integration & Security Tests (`tests/integration/erp.integration.test.ts`):** Vitest + Supertest suite against `TEST_DATABASE_URL` (`campussync_test`), protected by `resolveDatabaseUrl()`. Covers auth, CSRF, student isolation, faculty assignment isolation, atomic attendance rollback, timetable overlap conflict, full exam lifecycle + PDFs, concurrent password reset, `mustChangePassword` enforcement, concurrent application review, wrong-program enrollment, and account deactivation session revocation.
- **Browser E2E Tests (`tests/e2e/campus.e2e.spec.ts`):** Playwright suite across `1440x900` (desktop) and `390x844` (mobile) covering login, Student overview/attendance/exams/results/PDFs/refresh/access-restricted, Faculty classes/bulk attendance/student cross-check, Exam Cell & Admin directories, and mobile drawer navigation.

## 2. Actual Executed Results

| Check | Command | Result | Notes |
|---|---|---|---|
| Prisma Validate & Generate | `npm run db:validate && npm run db:generate` | **Passed** | Prisma Client `6.19.3` |
| MySQL Migration & Deploy | `npm run db:migrate`, `db:migrate:deploy` | **Passed** | Applied `20261203163348_init` to `campussync` & `campussync_test` |
| MySQL Seed / Demo Restore | `npm run db:demo:restore` | **Passed** | 3 depts, 4 programs, 18 subjects, 10 faculty, 60 students |
| ESLint | `npm run lint` | **Passed (0 errors)** | Shared, API, Web |
| TypeScript Strict Check | `npm run typecheck` | **Passed (0 errors)** | Shared, API, Web |
| Unit Tests | `npm test` | **5 / 5 passed** | Vitest `3.2.7` |
| MySQL Integration & Security | `npm run test:integration` | **9 / 9 passed** | Executed against `campussync_test` |
| Playwright E2E (Desktop + Mobile) | `npm run test:e2e` | **6 / 6 passed** | 3 desktop + 3 mobile workflows |
| Responsive Viewport Audit | Playwright `360..1920px` | **30 / 30 passed** | Zero horizontal overflow (`scrollW <= innerW`) |
| Production Build | `npm run build` | **Passed** | Shared + API + Vite bundle |
