# CampusSync — Repository Audit & Requirements Traceability Matrix

## 1. Baseline Repository Audit (Phase 1)

- **Branch at start:** `main` (`6ea7b37 first commit`)
- **Active development branch:** `feat/enterprise-platform`
- **Runtime observed:** Node.js `v24.12.0`, npm `11.7.0`, MySQL `8.0.44` (`MySQL80` on `localhost:3306`)
- **Legacy backup:** `campus.db` preserved at `backups/campus.db.bak` (gitignored); SQLite removed from active architecture.
- **Baseline tests (`node --test test.mjs`):** 14/14 passed before transformation.

## 2. Requirements Traceability Matrix

| Req ID | Requirement | Implementation Target | Implementation Status | Verification Status | Evidence / Notes |
|---|---|---|---|---|---|
| REQ-01 | Unified login, role redirect, persistent MySQL sessions, logout | `auth.router.ts`, `LoginPage.tsx`, `useAuth.tsx` | Implemented | Unit/Build Verified; DB Blocked | Typechecked & built; MySQL runtime blocked (`ERROR 1045`) |
| REQ-02 | Account status checks, password change, activation/deactivation, recovery tokens | `auth.router.ts`, `users.router.ts`, `AccountSecurityPage.tsx`, `AdminUsersPage.tsx` | Implemented | Typecheck & Build Verified | Password complexity & scrypt unit-tested (`5/5`) |
| REQ-03 | CSRF protection, rate limiting, security headers, audit logging | `auth.ts`, `app.ts`, `audit.router.ts`, `AdminAuditLogsPage.tsx` | Implemented | Typecheck & Build Verified | `X-CSRF-Token` + `helmet` + `express-rate-limit` |
| REQ-04 | RBAC (`ADMIN`, `EXAM_CELL`, `FACULTY`, `STUDENT`) & record isolation | `auth.ts`, `seed.ts`, all module routers | Implemented | Typecheck & Build Verified | Integration assertions written in `erp.integration.test.ts` |
| REQ-05 | Academic hierarchy (sessions, depts, programs, semesters, sections, subjects) | `academic.router.ts`, `AdminAcademicsPage.tsx` | Implemented | Typecheck & Build Verified | Relational FKs with `RESTRICT` archival protection |
| REQ-06 | Faculty assignments, enrollments, timetables with conflict detection | `academic.router.ts`, `AdminTimetablesPage.tsx` | Implemented | Typecheck & Build Verified | Section/faculty/room overlap checks implemented |
| REQ-07 | Student directory (search, filters, pagination, CSV import preview & export) | `students.router.ts`, `AdminStudentsPage.tsx` | Implemented | Typecheck & Build Verified | Row-level validation before atomic transaction |
| REQ-08 | Faculty directory & course assignments | `faculty.router.ts`, `AdminFacultyPage.tsx` | Implemented | Typecheck & Build Verified | Scoped assignments |
| REQ-09 | Student portal: Overview, Profile (limited edits), Courses, Timetable | `pages/student/*` | Implemented | Typecheck & Build Verified | Dedicated routes + Week/Day timetable |
| REQ-10 | Student attendance analytics (recorded sessions only, configurable threshold) | `attendance.router.ts`, `StudentAttendancePage.tsx` | Implemented | Typecheck & Build Verified | Future/unrecorded classes never counted as absent |
| REQ-11 | Faculty portal: Dashboard, My Classes, Batch Attendance transaction, Notices | `pages/faculty/*`, `attendance.router.ts` | Implemented | Typecheck & Build Verified | Atomic `$transaction`, mark-all-present, correction policy |
| REQ-12 | Exam sessions, subject mapping, windows, eligibility, applications | `examinations.router.ts`, `StudentExaminationsPage.tsx`, `AdminExaminationsPage.tsx` | Implemented | Typecheck & Build Verified | Duplicate & attendance threshold enforced |
| REQ-13 | Exam schedule conflicts, publication privacy, PDF admit cards | `examinations.router.ts`, `pdf.ts` | Implemented | Typecheck & Build Verified | PDFKit binary output gated on approval + published schedule |
| REQ-14 | Results lifecycle (`DRAFT -> VERIFIED -> PUBLISHED`), SGPA/CGPA, PDF report, audited corrections | `results.router.ts`, `AdminResultsPage.tsx`, `StudentResultsPage.tsx` | Implemented | Unit & Build Verified | `computeGrade` & `computeWeightedGpa` unit-tested (`5/5`) |
| REQ-15 | Targeted notices (campus, dept, course-scoped) | `notices.router.ts`, `AdminNoticesPage.tsx`, `FacultyNoticesPage.tsx` | Implemented | Typecheck & Build Verified | Faculty restricted to assigned subjects |
| REQ-16 | Exclusive MySQL 8.0 database architecture (no SQLite in new app) | `schema.prisma`, `env.ts`, `prisma.ts`, `seed.ts` | Implemented | Prisma Validated; Runtime Blocked | `prisma validate` & `prisma generate` passed |
| REQ-17 | Institutional design system, collapsible shell, mobile drawer | `styles/`, `components/ui/`, `layouts/AppShell.tsx` | Implemented | Vite Build Verified | Tailwind tokens `#142538`, `#285B97`, `#F5F6F8` |
| REQ-18 | Automated tests (Vitest, Supertest, Playwright) | `tests/unit/`, `tests/integration/`, `tests/e2e/` | Implemented | Unit Passed (`5/5`); DB/E2E Blocked | Awaits valid `campussync` MySQL credentials |
| REQ-19 | Documentation, Docker, Nginx, GitHub Actions CI | `docs/*`, `Dockerfile`, `docker-compose.yml`, `deploy/`, `.github/workflows/test.yml` | Implemented | Complete | Synchronized with actual workspace scripts |
