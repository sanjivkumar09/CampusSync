# CampusSync — Database Engineering (MySQL 8.0)

## 1. Database Engine & Isolation

CampusSync uses **MySQL 8.0+** exclusively via Prisma ORM (`provider = "mysql"`):
- `campussync`: Clean institutional operational and development database (`DATABASE_URL`). Initialized via `npm run db:init` (roles, permissions, and configurable system defaults only) and `npm run db:bootstrap-admin` (single initial administrator).
- `campussync_shadow`: Prisma migration shadow database (`SHADOW_DATABASE_URL`)
- `campussync_test`: Isolated test database (`TEST_DATABASE_URL`), guarded in `apps/api/src/config/env.ts` so `NODE_ENV=test` refuses to connect to any schema matching `DATABASE_URL` or lacking `test` in its database name. Synthetic test fixtures exist strictly in `tests/fixtures/seed-test-db.ts` and are never loaded into `campussync`.

## 2. Entity Relationship Diagram

```mermaid
erDiagram
  User ||--o{ UserRole : has
  Role ||--o{ UserRole : assigned
  Role ||--o{ RolePermission : grants
  Permission ||--o{ RolePermission : included
  User ||--o{ Session : owns
  User ||--o| Student : profile
  User ||--o| Faculty : profile
  Department ||--o{ Program : offers
  Program ||--o{ Semester : contains
  AcademicSession ||--o{ Section : runs
  Program ||--o{ Section : organizes
  Semester ||--o{ Section : divides
  Subject }o--|| Department : belongs
  Subject }o--|| Program : belongs
  Subject }o--|| Semester : belongs
  Faculty ||--o{ FacultyAssignment : teaches
  Subject ||--o{ FacultyAssignment : assigned
  Section ||--o{ FacultyAssignment : section
  Student ||--o{ Enrollment : registers
  Subject ||--o{ Enrollment : enrolled
  ClassSession ||--o{ AttendanceRecord : records
  Student ||--o{ AttendanceRecord : marks
  ExamSession ||--o{ ExamSubject : covers
  ExamSession ||--o{ ExamApplication : receives
  ExamApplication ||--o| AdmitCard : issues
  ExamSession ||--o{ ExamSchedule : schedules
  ExamSession ||--o{ Result : produces
  Result ||--o{ ResultCorrectionLog : tracks
```

## 3. Relational Integrity & Constraints

- **Unique composite keys** prevent duplicate enrollments (`studentId, subjectId, academicSessionId`), duplicate attendance (`classSessionId, studentId`), duplicate exam applications (`examSessionId, studentId`), duplicate exam schedules (`examSessionId, subjectId`), and duplicate results (`examSessionId, studentId, subjectId`).
- **Foreign keys** enforce `RESTRICT` on core academic references (`Department`, `Program`, `Semester`, `Section`, `Subject`) to block accidental deletion of historical data.
- **Indexes** cover student cohorts, attendance lookups, exam application statuses, result states, and audit timestamps.
