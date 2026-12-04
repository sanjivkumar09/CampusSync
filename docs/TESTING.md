# CampusSync — Testing & Verification Report

## 1. Test Suites

- **Unit Tests (`tests/unit/shared.test.ts`):** Vitest suite covering grade calculation (`computeGrade`), weighted SGPA/CGPA (`computeWeightedGpa`), `Asia/Kolkata` academic date/weekday helpers, `usernameSchema`, `deriveUsername`, unified `loginSchema` (`identifier`), `strongPasswordSchema`, production env guards (`validateProductionEnv` blocking weak bootstrap credentials & local bootstrap mode in production), ISO date/time validation, and `scrypt` salted password hashing/verification.
- **MySQL Integration & Security Tests (`tests/integration/erp.integration.test.ts`):** Vitest + Supertest suite against isolated `TEST_DATABASE_URL` (`campussync_test`), protected by `resolveDatabaseUrl()`. Covers:
  - Clean installation (`initializeSystemConfig`, zero synthetic records), local-only weak bootstrap guardrails, repeated `bootstrapInitialAdmin` idempotency, username login (`admin`), mandatory password change (`403 PASSWORD_CHANGE_REQUIRED`), empty `0`-count dashboard metrics, duplicate username prevention (`409`), and clean-install setup from empty DB (`session -> department -> program -> section -> subject -> faculty -> student -> username login`).
  - Core ERP & security workflows using isolated `tests/fixtures/seed-test-db.ts` (`@fixture.test`): auth, CSRF, student isolation, faculty assignment isolation, atomic attendance rollback, timetable overlap conflict, concurrent `Serializable` timetable & exam schedule conflict protection, full exam lifecycle + PDFs, concurrent password reset, concurrent application review, wrong-program enrollment, and account deactivation session revocation.
- **Browser E2E Tests (`tests/e2e/campus.e2e.spec.ts`):** Playwright suite executed via `scripts/ci-e2e.mjs` against an isolated server backed strictly by `campussync_test` across `1440x900` (desktop) and `390x844` (mobile), verifying zero demo shortcuts on `/login`, username/email sign-in, PDF downloads, faculty bulk attendance, full examination lifecycle, and responsive navigation.

## 2. Clean Installation Acceptance Verification (Live Clean MySQL)

- Clean operational database (`campussync`) verified after `npm run db:init` + `npm run db:bootstrap-admin` and server restart (`SERVE_STATIC_WEB=true`):
  - Users: `1` (`username: admin`, role `ADMIN`, `status: ACTIVE`, `mustChangePassword: true`, salted scrypt hash)
  - Students: `0`, Faculty: `0`, Exam Controllers: `0`
  - Departments: `0`, Programs: `0`, Academic Sessions: `0`, Semesters: `0`, Sections: `0`, Subjects: `0`
  - Attendance / Class Sessions: `0`, Examination Sessions / Applications / Schedules / Admit Cards: `0`, Results: `0`, Notices: `0`
  - Roles: `4`, Permissions: `19`, System Config Keys: `3`, Grading Rules: `8`
  - Migrations Applied: `2` (`20261203163348_init`, `20261204102000_add_user_username`)

## 3. Executed Check Results

| Check | Command | Result | Notes |
|---|---|---|---|
| Prisma Validate & Generate | `npm run db:validate && npm run db:generate` | **Passed** | Prisma Client `6.19.3` |
| MySQL Migrations | `npm run db:migrate:deploy` | **Passed** | Applied `init` & `add_user_username` on `campussync` & `campussync_test` |
| Clean System Init & Admin Bootstrap | `npm run db:init && npm run db:bootstrap-admin` | **Passed** | Roles/permissions/defaults + 1 initial `admin` (idempotent on re-run) |
| ESLint | `npm run lint` | **Passed (0 errors)** | Shared, API, Web |
| TypeScript Strict Check | `npm run typecheck` | **Passed (0 errors)** | Shared, API, Web |
| Unit Tests | `npm test` | **7 / 7 passed** | Vitest `3.2.7` |
| MySQL Integration & Security | `npm run test:integration` | **11 / 11 passed** | Executed against `campussync_test` |
| Playwright E2E (Isolated Test Server) | `npm run test:e2e` | **7 passed, 1 skipped** | Desktop `1440x900` & Mobile `390x844` |
| Clean UI & Empty Modules Inspection | Playwright live check on clean DB | **Passed (0 issues)** | Verified `/login`, `/account/security`, zero-count dashboard, and all empty admin routes |
| Production Build | `npm run build` | **Passed** | Shared + API + Vite bundle |
