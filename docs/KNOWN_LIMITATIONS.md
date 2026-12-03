# CampusSync — Known Limitations & Blocker Status

## Current Environment Blocker (MySQL Runtime Execution)
- **Observation:** `MySQL80` (`8.0.44`) is running locally on `localhost:3306`, but authenticating with the configured local credentials returned `ERROR 1045 (28000): Access denied for user 'campussync'@'localhost' (using password: YES)`.
- **Impact:** Live MySQL schema migration (`prisma migrate dev`), database seeding (`npm run db:seed`), Supertest MySQL integration tests (`npm run test:integration`), and live browser verification against MySQL could not be executed in this environment until valid credentials/grants for `campussync@localhost` are applied on `MySQL80`.

## Functional Scope Notes
- **Password Reset Delivery:** Implemented via administrator-assisted one-time expiring recovery tokens (`POST /api/v1/users/:id/reset-token` + `POST /api/v1/auth/reset-password`) rather than an external SMTP/email server.
- **Legacy Prototype Files:** Original `server.mjs`, `public/*`, `test.mjs`, and `backups/campus.db.bak` remain preserved outside the new `apps/` workspaces until live MySQL end-to-end verification is completed.
- **Formal Accessibility & Security Audits:** Code follows WCAG 2.2 AA practices and OWASP session/CSRF patterns, but formal third-party accessibility certification and penetration testing are required prior to institutional production rollout.
