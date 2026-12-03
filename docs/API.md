# CampusSync — REST API v1 Reference

All API endpoints are mounted under `/api/v1` and return JSON errors in the standardized envelope:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable description",
    "details": []
  }
}
```
State-changing authenticated endpoints (`POST`, `PUT`, `PATCH`, `DELETE`) require both the `HttpOnly` session cookie (`campussync_sid`) and the `X-CSRF-Token` header returned by `/api/v1/auth/login` or `/api/v1/auth/me`.

## Endpoints

### System & Auth
- `GET /api/v1/health` — Database health check (`200` when MySQL responds, `503` when unreachable)
- `GET /api/v1/auth/config` — Public `{ demoMode, institutionName }`
- `POST /api/v1/auth/login` — Authenticate with `{ email, password }`; sets HttpOnly cookie and returns user + `csrfToken`
- `GET /api/v1/auth/me` — Current authenticated user profile, roles, permissions, and `csrfToken`
- `POST /api/v1/auth/logout` — Revokes active session in MySQL and clears cookie
- `POST /api/v1/auth/change-password` — Changes current password and revokes other sessions
- `POST /api/v1/auth/reset-password` — Completes administrator-assisted recovery using one-time token

### Users & Governance (`users.manage` / `audit.read`)
- `GET /api/v1/users` — Paginated user directory (`page`, `pageSize`, `search`, `status`, `role`)
- `GET /api/v1/users/roles` — Roles and permissions matrix
- `POST /api/v1/users` — Create staff (`ADMIN` / `EXAM_CELL`) account
- `PATCH /api/v1/users/:id/status` — Activate, deactivate, or suspend user (revokes sessions on deactivation)
- `PUT /api/v1/users/roles/:roleId/permissions` — Update role permission assignments
- `POST /api/v1/users/:id/reset-token` — Issue single-use expiring recovery token
- `GET /api/v1/audit-logs` — Paginated, filterable audit trail

### Academic Administration
- `GET / POST / PATCH /api/v1/academic/sessions`
- `GET / POST / PATCH /api/v1/academic/departments`
- `GET / POST /api/v1/academic/programs`
- `GET /api/v1/academic/semesters`
- `GET / POST /api/v1/academic/sections`
- `GET / POST / PATCH /api/v1/academic/subjects`
- `GET / POST /api/v1/academic/faculty-assignments`
- `GET / POST /api/v1/academic/enrollments`
- `GET / POST / DELETE /api/v1/academic/timetables` (validates section, faculty, and room overlaps)
- `GET / PATCH /api/v1/academic/settings` & `PUT /api/v1/academic/grading-rules`
- `GET /api/v1/academic/admin-summary`

### Students & Faculty
- `GET /api/v1/students/me/overview` — Live student dashboard metrics
- `GET / PATCH /api/v1/students/me/profile` — Personal contact fields only (`phone`, `guardianName`, `address`)
- `GET / POST /api/v1/students`, `GET / PATCH /api/v1/students/:id`
- `GET /api/v1/students/export` — Filtered CSV export
- `POST /api/v1/students/import/preview` & `POST /api/v1/students/import/commit`
- `GET /api/v1/faculty/me/dashboard`, `GET /api/v1/faculty/me/classes`
- `GET / POST /api/v1/faculty`, `PATCH /api/v1/faculty/:id`

### Attendance
- `GET /api/v1/attendance/sessions` — Role-scoped conducted class sessions
- `POST /api/v1/attendance/batch` — Transactional classroom attendance marking and policy-windowed corrections
- `GET /api/v1/attendance/student-summary` — Subject-wise & overall attendance derived strictly from conducted sessions

### Examinations & Results
- `GET / POST /api/v1/examinations`, `POST /api/v1/examinations/:id/subjects`
- `GET / POST /api/v1/examinations/applications`, `PATCH /api/v1/examinations/applications/:id/review`
- `GET / POST /api/v1/examinations/schedules`, `PATCH /api/v1/examinations/schedules/:id/publish`
- `GET /api/v1/examinations/admit-cards`, `POST /api/v1/examinations/admit-cards/issue`, `GET /api/v1/examinations/admit-cards/:id/pdf`
- `GET /api/v1/results`, `POST /api/v1/results/bulk`, `PATCH /api/v1/results/verify`, `PATCH /api/v1/results/publish`, `POST /api/v1/results/:id/correct`
- `GET /api/v1/results/report/:examSessionId/pdf`

### Notices
- `GET / POST / PATCH /api/v1/notices`
