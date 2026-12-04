# CampusSync — Testing & Verification Report

## 1. Test Suites

- **Unit Tests (`tests/unit/shared.test.ts`):** Vitest tests covering grade calculation (`computeGrade`), weighted SGPA/CGPA (`computeWeightedGpa`), `Asia/Kolkata` academic date/weekday helpers, ISO date/time validation, login/password Zod schemas, and `scrypt` salted password hashing/verification.
- **MySQL Integration & Security Tests (`tests/integration/erp.integration.test.ts`):** Vitest + Supertest suite against `TEST_DATABASE_URL` (`campussync_test`), protected by `resolveDatabaseUrl()`. Covers auth, CSRF, student isolation, faculty assignment isolation, atomic attendance rollback, timetable overlap conflict, concurrent `Serializable` timetable & exam schedule conflict protection, full exam lifecycle + PDFs, concurrent password reset, `mustChangePassword` enforcement, concurrent application review, wrong-program enrollment, and account deactivation session revocation.
- **Browser E2E Tests (`tests/e2e/campus.e2e.spec.ts`):** Playwright suite across `1440x900` (desktop) and `390x844` (mobile) covering login, Student overview/attendance/exams/results/PDFs/refresh/access-restricted, Faculty classes/bulk attendance/student cross-check, deterministic full browser examination lifecycle (student onboarding -> application -> Exam Cell approval -> admit card -> marks entry -> verification -> publication), Exam Cell & Admin directories, and mobile drawer navigation.

## 2. Actual Executed Results

| Check | Command | Result | Notes |
|---|---|---|---|
| Prisma Validate & Generate | `npm run db:validate && npm run db:generate` | **Passed** | Prisma Client `6.19.3` |
| MySQL Migration & Deploy | `npm run db:migrate`, `db:migrate:deploy` | **Passed** | Applied `20261203163348_init` to `campussync` & `campussync_test` |
| MySQL Demo Restore | `DEMO_RESTORE_CONFIRM=RESTORE_DEMO_DATABASE npm run db:demo:restore` | **Passed** | Pre-restore backup verified + 3 depts, 4 programs, 18 subjects, 10 faculty, 60 students |
| ESLint | `npm run lint` | **Passed (0 errors)** | Shared, API, Web |
| TypeScript Strict Check | `npm run typecheck` | **Passed (0 errors)** | Shared, API, Web |
| Unit Tests | `npm test` | **6 / 6 passed** | Vitest `3.2.7` |
| MySQL Integration & Security | `npm run test:integration` | **10 / 10 passed** | Executed against `campussync_test` |
| Playwright E2E (Desktop + Mobile) | `npx playwright test --reporter=list` | **7 passed, 1 skipped** | Full exam lifecycle intentionally runs once on desktop; all 7 executed tests pass |
| Cross-Role Visual & Mobile Audit | Playwright `1440x900` & `390x844` across all 4 roles | **56 / 56 screenshots clean** | Zero console errors, zero HTTP 500s, zero horizontal overflow |
| Combined Production Build | `npm run build` + `SERVE_STATIC_WEB=true` | **Passed** | Verified `/api/v1/health`, static assets, SPA refresh, HttpOnly cookies, and MySQL session persistence across restart |
