# CampusSync — System Architecture

## 1. High-Level Architecture

CampusSync is implemented as a modular monolith using npm workspaces, backed exclusively by MySQL 8.0 via Prisma ORM.

```mermaid
flowchart LR
  Browser["Browser (React 19 + Vite + Tailwind)"] -->|"HTTPS / Cookie + X-CSRF-Token"| Nginx["Nginx Reverse Proxy"]
  Nginx -->|"Proxy /api/v1 & static SPA"| Express["Express.js API (:4000)"]
  Express --> AuthMW["Auth & RBAC Middleware"]
  AuthMW --> Modules["Domain Modules (Academic, Students, Faculty, Attendance, Exams, Results, Notices, Audit)"]
  Modules --> Prisma["Prisma ORM (v6.19.3)"]
  Modules --> PDF["PDFKit Document Engine"]
  Prisma --> MySQL[("MySQL 8.0 Server")]
```

## 2. Workspace Structure

```text
CampusSync/
├── apps/
│   ├── api/
│   │   ├── prisma/schema.prisma
│   │   ├── scripts/prisma-env.mjs
│   │   └── src/
│   │       ├── config/        # Zod env validation + MySQL test safety guard
│   │       ├── middleware/    # Session auth, CSRF, RBAC, error handling
│   │       ├── modules/       # Resource-oriented REST routers
│   │       ├── scripts/       # Idempotent MySQL seed script
│   │       └── utils/         # Scrypt hashing, pagination, audit, PDFKit
│   └── web/
│       └── src/
│           ├── components/    # Reusable enterprise UI primitives
│           ├── hooks/         # AuthProvider & RBAC route helpers
│           ├── layouts/       # Collapsible sidebar & mobile drawer AppShell
│           ├── pages/         # Student, Faculty, and Admin portals
│           ├── routes/        # React Router protected routing
│           ├── services/      # CSRF-aware fetch & PDF/CSV downloads
│           └── styles/        # Centralized institutional design tokens
├── packages/shared/           # Zod validators, permission constants, GPA math
├── tests/                     # Vitest unit, Supertest integration, Playwright E2E
├── deploy/                    # Nginx reverse proxy example
└── docs/                      # Technical & operational documentation
```

## 3. Authentication & Examination Workflows

```mermaid
sequenceDiagram
  participant C as Client (React)
  participant A as Express API
  participant DB as MySQL 8.0

  C->>A: POST /api/v1/auth/login (email, password)
  A->>DB: Lookup active user + verify scrypt hash
  A->>DB: Create Session (tokenHash, csrfToken, expiresAt)
  A-->>C: Set HttpOnly Cookie + return csrfToken & roles
  C->>A: POST /api/v1/attendance/batch (Cookie + X-CSRF-Token)
  A->>DB: Verify session, CSRF, faculty assignment & enrollment
  A->>DB: Atomic $transaction (ClassSession + AttendanceRecords + AuditLog)
  A-->>C: 201 Created
```

```mermaid
flowchart TD
  Draft["Exam Session Configured"] --> Open["Registration Window Open"]
  Open -->|"Eligibility >= Threshold & Active Enrollment"| Submitted["Application Submitted"]
  Submitted --> Approved["Exam Cell Approved"]
  Submitted --> Rejected["Rejected (Reason Stored)"]
  Approved -->|"Published Schedule Exists"| AdmitCard["PDF Admit Card Issued"]
  Open --> MarksDraft["Marks Entry (DRAFT)"]
  MarksDraft --> Verified["Exam Cell Verified (VERIFIED)"]
  Verified --> Published["Published (PUBLISHED)"]
  Published -->|"Controlled Correction + Reason"| CorrectionLog["ResultCorrectionLog + AuditLog"]
```
