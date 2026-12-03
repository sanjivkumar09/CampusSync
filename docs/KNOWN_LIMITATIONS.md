# CampusSync — Known Limitations & Scope Notes

## Functional Scope Notes
- **Password Reset Delivery:** Implemented via administrator-assisted one-time expiring recovery tokens (`POST /api/v1/users/:id/reset-token` + `POST /api/v1/auth/reset-password`) rather than an external SMTP/email server.
- **Database Backup Preservation:** The deprecated SQLite prototype database backup remains stored outside version control at `backups/campus.db.bak`.
- **Production Readiness:** Formal third-party security penetration testing, independent WCAG 2.2 AA accessibility auditing, and load testing should be completed prior to deploying with real institutional student records.
- **Demo Mode:** Ensure `DEMO_MODE="false"` in production `.env` so demonstration quick-login shortcuts and unofficial document banners are disabled.
