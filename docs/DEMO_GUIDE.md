# CampusSync — College Demonstration Guide (5–8 Minutes)

## 1. Pre-Demo Preparation

Before starting the demonstration, restore a clean synthetic dataset (only in `DEMO_MODE=true` against a designated demonstration database):

```bash
DEMO_RESTORE_CONFIRM=RESTORE_DEMO_DATABASE npm run db:demo:restore
npm run dev
```

On PowerShell:

```powershell
$env:DEMO_RESTORE_CONFIRM='RESTORE_DEMO_DATABASE'; npm run db:demo:restore; npm run dev
```

Open **http://localhost:5173** (or combined production demo mode on `:4000` with `SERVE_STATIC_WEB=true`).

### Demonstration Accounts (`DEMO_SEED_PASSWORD=CampusDemo123!`)

| Role | Email | Purpose in Demo |
|---|---|---|
| **Administrator** | `admin@demo.test` | Academic setup, student directory (60 students), audit log |
| **Examination Controller** | `examcell@demo.test` | Application review, exam schedules, marks verification & publication |
| **Faculty** | `faculty@demo.test` | Assigned classes (`BCA301`, etc.), bulk classroom attendance |
| **Student (Eligible)** | `student@demo.test` | `87.5%` attendance, approved exam app, admit card PDF, published SGPA `8.85` |
| **Student (Ineligible)** | `student3@demo.test` | `50.0%` attendance (<75%), rejected application with recorded reason |

---

## 2. Presentation Sequence

1. **Problem Statement (30s):** Explain how CampusSync replaces fragmented spreadsheets and paper registers with a single MySQL-backed academic ERP covering attendance, examinations, admit cards, and verified transcripts.
2. **Administrator Operations (`admin@demo.test`, 1m):** Show `/admin/overview` live MySQL metrics, open `/admin/students` to demonstrate search, department/program filters, pagination (`60` students), CSV export, and `/admin/audit-logs`.
3. **Faculty Classroom Attendance (`faculty@demo.test`, 1.5m):** Sign out and log in as Dr. Meera Sharma. Open `/faculty/classes` to show assigned rosters, then `/faculty/attendance` to mark a lecture session (`Mark All Present`, toggle one student `Absent`, save in one database transaction).
4. **Student Attendance & Isolation (`student@demo.test`, 1m):** Sign in as Aarav Singh. Show `/student/overview` and `/student/attendance` reflecting the newly recorded session, plus `/student/timetable` (Week/Day view).
5. **Examination Lifecycle (`student@demo.test` -> `examcell@demo.test`, 2m):**
   - On `/student/examinations`, show submitted/approved application status, published exam timetable, and click **Download Admit Card PDF** (`AC-2026-0001`, marked unofficial demonstration copy).
   - Sign in as `examcell@demo.test`, open `/admin/examinations` and `/admin/results` to show `DRAFT -> VERIFIED -> PUBLISHED` workflow and audited post-publication correction.
6. **Student Grade Report & Security Wrap-Up (`student@demo.test`, 1m):** Open `/student/results`, show SGPA `8.85` and **Download Grade Report PDF**. Summarize MySQL 8.0 relational constraints, salted `scrypt` hashes, HttpOnly sessions, CSRF protection, and automated Vitest/Supertest/Playwright test results.
