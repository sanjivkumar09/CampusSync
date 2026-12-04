# CampusSync — User Guide

## Initial Clean Installation Setup Sequence
1. Sign in as the bootstrapped administrator (`admin` username) and complete mandatory initial password change at `/account/security`.
2. Review institutional policies and grading brackets under `/admin/settings`.
3. Open `/admin/academics` and configure in order: **Academic Session** (mark current active) -> **Department** -> **Degree Program** (auto-creates semesters) -> **Class Sections** -> **Subjects**.
4. Register **Faculty Members** (`/admin/faculty`) and assign them to subjects/sections.
5. Register **Students** (`/admin/students`) into programs/semesters/sections and configure **Timetables** (`/admin/timetables`).
6. Record classroom **Attendance** (`/faculty/attendance`), configure **Examinations** (`/admin/examinations`), review candidate applications, publish schedules, issue admit cards, and enter/verify/publish **Results** (`/admin/results`).

## Student Portal
- **Overview:** View current program/semester, today's classes, course-wise attendance rates, upcoming published exams, and announcements.
- **My Courses & Timetable:** Inspect enrolled subjects, credits, and switch between Week and Day timetable views.
- **Attendance:** Track recorded sessions, present/absent counts, subject filters, and eligibility threshold alerts.
- **Examination Centre:** Apply to open exam sessions within registration windows, track approval/rejection reasons, view published exam timetables, and download PDF admit cards.
- **Results:** View published semester statements of marks, SGPA/CGPA, and download PDF grade reports.
- **My Profile:** Update permitted personal contact details (`phone`, `guardianName`, `address`); official institutional records remain locked.

## Faculty Portal
- **Dashboard & My Classes:** Review today's schedule, assigned subjects/sections, and enrolled student rosters.
- **Classroom Attendance:** Select an assigned class and session date/time, mark attendance (with Mark All Present/Absent controls), review totals, and save in one atomic transaction. Corrections within the configured window require a documented reason.
- **Course Notices:** Publish, view, and archive announcements scoped strictly to assigned subjects.

## Administrator & Examination Cell Portal
- **Operations Overview:** Monitor active students, faculty, subjects, pending exam applications, open sessions, and unpublished results.
- **Students & Faculty:** Search/filter/paginate directories, create accounts, enroll students, assign faculty courses, export CSV, and preview/commit bulk CSV imports.
- **Academic Setup & Timetables:** Manage sessions, departments, programs, subjects, and conflict-free class schedules.
- **Examination Control:** Configure exam sessions, approve/reject applications with reasons, schedule papers with room/cohort conflict checks, publish timetables, and issue admit cards.
- **Results & Governance:** Enter bulk draft marks, verify, publish, perform audited post-publication corrections, manage RBAC permissions, issue password recovery tokens, and inspect audit logs.
