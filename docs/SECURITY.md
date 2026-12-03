# CampusSync — Security Architecture & Controls

## 1. Implemented Security Controls

- **Password Hashing:** Salted `scrypt` (`64`-byte derived key) verified via `crypto.timingSafeEqual`. Passwords are never stored or logged in plaintext.
- **Persistent MySQL Sessions:** Opaque 256-bit random session tokens; only their `SHA-256` hash (`tokenHash`) is stored in the `sessions` table. Sessions support explicit expiration (`SESSION_TTL_HOURS`) and immediate revocation on logout, password change, or account deactivation.
- **Cookie & CSRF Defense:** Session IDs are issued via `HttpOnly`, `SameSite=Lax` (and `Secure` when `COOKIE_SECURE=1`) cookies. All mutating `/api/v1` requests require a session-bound `X-CSRF-Token` header verified server-side.
- **Rate Limiting:** `express-rate-limit` throttles `/api/v1/auth/login` and `/api/v1/auth/reset-password`.
- **RBAC & Record Isolation:** Every endpoint validates roles and granular permissions (`ADMIN`, `EXAM_CELL`, `FACULTY`, `STUDENT`) via middleware, and queries enforce ownership:
  - Students cannot view other students' profiles, attendance, admit cards, PDF transcripts, or unpublished schedules/results.
  - Faculty can only record attendance and publish student notices for explicitly assigned subjects/sections.
  - Only Examination Cell / Admin users with `results.verify` / `results.publish` / `results.correct` permissions can transition or amend results.
- **Input Validation & Headers:** Zod schemas validate every payload; Prisma parameterized queries prevent SQL injection; `helmet` enforces strict `Content-Security-Policy`, `frame-ancestors 'none'`, and `X-Content-Type-Options: nosniff`.
- **Environment Hygiene:** `.env` and `backups/` are excluded from Git via `.gitignore`.
