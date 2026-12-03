# CampusSync
University Student ERP & Examination Portal — academic demonstration with fictional records. Not an official university system.

## Run locally
Install Node.js 22.13+ (Node 22 LTS recommended). No npm dependencies are required.
```sh
npm test
npm start
```
Open http://localhost:3000. The SQLite database is automatically created in `campus.db`; changes persist across restarts. To reset demo data, stop the server and remove that file (this destroys local changes).

| Role | Email |
|---|---|
| Student | student@demo.test |
| Second student | student2@demo.test |
| Faculty | faculty@demo.test |
| Administrator | admin@demo.test |

All demo passwords: `CampusDemo123!`. Never enter real student information. Public demo accounts are shared and changes made by other users may be visible within their roles.

## Demonstration workflow
1. Admin creates faculty/student accounts, courses and enrollments, and sets an exam submission window.
2. Faculty records attendance for assigned courses and posts course notices.
3. Student checks attendance and submits an application.
4. Admin reviews the application, publishes schedules and enters/publishes marks.
5. Student views approved admit-card details (printable) and published results.

## Architecture and limitations
This runnable implementation uses vanilla HTML/CSS/JS, Node HTTP and SQLite rather than the report's proposed React/Express/MySQL stack because dependency downloads were unavailable. Academic sessions are course fields; exam-cell permissions use the admin role. Profile editing/deletion, standalone session management, production account recovery, fine-grained admin permissions and institutional eligibility rules are not implemented. The demo uses simple acceptance + schedule publication for admit cards. Sessions are held in memory and expire after eight hours; restarting invalidates them. The built-in SQLite interface in Node 22 may emit an experimental warning. Do not treat this as production-ready.

Security: salted scrypt hashes, HttpOnly SameSite cookies, parameterized statements, server-side permissions and input checks, uniqueness constraints and mutation audit log. Public shared demo credentials are intentionally not suitable for real deployment. For HTTPS behind a reverse proxy set `COOKIE_SECURE=1`. For deployment restrict access or use a disposable demo database, implement account administration and persistent session storage, and arrange a security review.

## GitHub and hosting
Create an empty GitHub repository named `CampusSync` (do not initialize with README), then run inside this directory:
```sh
git init
git add .
git commit -m "Build CampusSync academic ERP prototype"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/CampusSync.git
git push -u origin main
```
GitHub Actions runs the automated tests on pushes. GitHub Pages only serves static files and cannot run this server or SQLite. Deploy the repository to a Node-compatible host or your Ubuntu server. Configure `PORT` as needed, `DB_PATH` to a writable persistent volume, and `COOKIE_SECURE=1` when HTTPS is enabled. Start with `npm start`. Use a reverse proxy with HTTPS and restricted access. Back up the stopped application's database file to protected storage; restore to a separate test instance before using it.

## Verification
`npm test` runs real HTTP integration tests against an isolated in-memory database. See TEST-RESULTS.txt for the actual run. Browser compatibility, production security, and backup restoration require additional verification.
