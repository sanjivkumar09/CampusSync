# CampusSync v2.0 — Release Hardening Checklist

Branch: `release/campussync-v2-hardening` (from `main` @ `56e30a0`)

## Baseline Verification
- [x] `git status` clean and release branch `release/campussync-v2-hardening` created
- [x] MySQL 8.0.44 connectivity verified (`campussync`, `campussync_test`, `campussync_shadow`)
- [x] Development database backed up to `backups/campussync_dev_baseline.sql`
- [x] Baseline `lint`, `typecheck`, `npm test` (5/5), `npm run test:integration` (6/6), and `npm run build` passed
- [x] Baseline screenshots captured for Student, Faculty, Administrator, and Examination Controller workspaces

## P0 Security & Deployment Hardening
- [x] **2.1 Production environment safety:** Enforced in `apps/api/src/config/env.ts` (rejects unsafe `SESSION_SECRET`, wildcard `CORS_ORIGIN`, `DEMO_MODE=true` without `ALLOW_DEMO_DEPLOYMENT=true`, and requires `COOKIE_SECURE=1` in institutional production)
- [x] **2.2 Secure seeded accounts:** `seedDatabase` blocked in production without `ALLOW_DEMO_SEED=true`; existing user passwords never overwritten; added separate `apps/api/src/scripts/bootstrap-admin.ts` (`db:bootstrap-admin`) and `demo-restore.ts` (`db:demo:restore`)
- [x] **2.3 Atomic password reset:** Conditional `updateMany({ where: { tokenHash, usedAt: null, expiresAt: { gt: now } } })` inside `$transaction` + concurrent reset regression test passing
- [x] **2.4 Mandatory password change enforcement:** Central `requirePasswordChanged` middleware blocks all non-auth endpoints with `403 PASSWORD_CHANGE_REQUIRED` + frontend `/account/security` redirect + integration test passing
- [x] **2.5 Reverse proxy & rate limiting:** Explicit `TRUST_PROXY` setting in Express (`resolveTrustProxy()`), `skipSuccessfulRequests: true` on `loginLimiter`, and updated `deploy/nginx.conf.example`
- [x] **2.6 Session & cache isolation:** `queryClient.cancelQueries` + cache eviction on login/logout/401 + multi-tab `storage` sync + periodic expired session cleanup

## P0 CI, Workflows & Concurrency
- [x] **3.1 CI pipeline:** Removed `|| prisma db push` fallback in `.github/workflows/test.yml`, added root `db:validate`, added MySQL readiness wait + Playwright E2E job
- [x] **4.1–4.4 Cross-role E2E workflows:** Verified Student, Faculty, Exam Cell, and Admin workflows end-to-end against MySQL
- [x] **5.1 Concurrency & business integrity:** Atomic `updateMany` on exam application reviews, transactional timetable/exam schedule conflict checks, full-batch result verify/publish count checks, and enrollment program/session validation

## P1 UI/UX, PDFs, Responsiveness & Documentation
- [x] **6–8 UI/UX & Completeness:** Refined attendance eligibility badges, added `FacultyProfilePage` (`/faculty/profile`), added `ConfirmDialog` confirmations on destructive actions, fixed `LoginPage` toggle aria-label
- [x] **9 PDF Quality:** Verified real Admit Card PDF (`2428` bytes, `%PDF-1.3`) and Grade Report PDF (`2353` bytes, `%PDF-1.3`) generated from MySQL with demonstration banners and pagination safety
- [x] **10 Mobile Responsiveness:** Verified zero horizontal overflow (`scrollWidth <= innerWidth`) across `360px`, `390px`, `768px`, `1024px`, `1440px`, and `1920px`
- [x] **11–18 Final Gate & Visual Sprint:** Restricted `demo-restore.ts` to designated demo DBs with explicit confirmation, verified backup capture, and dedicated connection restoring `FOREIGN_KEY_CHECKS`; blocked/auto-disabled `@demo.test` accounts when `DEMO_MODE=false`; deduplicated auth middleware in `app.ts`; added `Serializable` transactions with bounded retries (`withSerializableTransaction`) for login, timetable slots, and exam schedules; standardized `Asia/Kolkata` date helpers; fixed CSS Grid/Flex `min-w-0` mobile overflow across all roles (`56/56` screenshots clean); visually verified Admit Card & Grade Report PDFs; prepared Ubuntu deployment configs (`deploy/ecosystem.config.cjs`, `deploy/campussync.service`, `docs/DEPLOYMENT.md`); verified combined production startup (`SERVE_STATIC_WEB=true`), Vitest unit (`6/6`), MySQL integration (`10/10`), and Playwright E2E (`7 passed, 1 skipped`)
