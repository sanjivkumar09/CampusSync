import { pathToFileURL } from 'node:url';
import {
  AcademicStatus,
  AttendanceStatus,
  ClassSessionStatus,
  DayOfWeek,
  DegreeType,
  EnrollmentStatus,
  ExamApplicationStatus,
  ExamSessionStatus,
  ExamType,
  FacultyStatus,
  NoticeAudience,
  NoticeStatus,
  PrismaClient,
  PublishStatus,
  RecordStatus,
  ResultStatus,
  UserStatus,
} from '@prisma/client';
import { computeGrade, PERMISSIONS, ROLES } from '@campussync/shared';
import { env } from '../config/env.js';
import { prisma as defaultPrisma } from '../config/prisma.js';
import { hashPassword } from '../utils/password.js';

const ROLE_PERMISSION_MATRIX: Record<string, string[]> = {
  [ROLES.ADMIN]: Object.values(PERMISSIONS),
  [ROLES.EXAM_CELL]: [
    PERMISSIONS.STUDENTS_READ,
    PERMISSIONS.EXAMS_CONFIGURE,
    PERMISSIONS.EXAMS_REVIEW,
    PERMISSIONS.EXAMS_SCHEDULE,
    PERMISSIONS.RESULTS_ENTER,
    PERMISSIONS.RESULTS_VERIFY,
    PERMISSIONS.RESULTS_PUBLISH,
    PERMISSIONS.RESULTS_CORRECT,
    PERMISSIONS.NOTICES_PUBLISH_ALL,
    PERMISSIONS.AUDIT_READ,
  ],
  [ROLES.FACULTY]: [
    PERMISSIONS.ATTENDANCE_MARK,
    PERMISSIONS.ATTENDANCE_CORRECT,
    PERMISSIONS.NOTICES_PUBLISH_COURSE,
  ],
  [ROLES.STUDENT]: [],
};

const PERMISSION_META: Array<{ code: string; module: string; description: string }> = [
  { code: PERMISSIONS.ACADEMIC_MANAGE, module: 'academic', description: 'Manage sessions, departments, programs, semesters, sections, and subjects' },
  { code: PERMISSIONS.STUDENTS_READ, module: 'students', description: 'View student directory and profiles' },
  { code: PERMISSIONS.STUDENTS_WRITE, module: 'students', description: 'Create, update, enroll, and import students' },
  { code: PERMISSIONS.FACULTY_MANAGE, module: 'faculty', description: 'Manage faculty profiles and course assignments' },
  { code: PERMISSIONS.TIMETABLE_MANAGE, module: 'timetable', description: 'Configure class timetables' },
  { code: PERMISSIONS.ATTENDANCE_MARK, module: 'attendance', description: 'Mark classroom attendance for assigned courses' },
  { code: PERMISSIONS.ATTENDANCE_CORRECT, module: 'attendance', description: 'Correct recorded attendance within policy window' },
  { code: PERMISSIONS.EXAMS_CONFIGURE, module: 'examinations', description: 'Create and manage examination sessions and subjects' },
  { code: PERMISSIONS.EXAMS_REVIEW, module: 'examinations', description: 'Approve or reject examination applications and issue admit cards' },
  { code: PERMISSIONS.EXAMS_SCHEDULE, module: 'examinations', description: 'Create and publish examination schedules' },
  { code: PERMISSIONS.RESULTS_ENTER, module: 'results', description: 'Enter draft subject marks' },
  { code: PERMISSIONS.RESULTS_VERIFY, module: 'results', description: 'Verify draft marks prior to publication' },
  { code: PERMISSIONS.RESULTS_PUBLISH, module: 'results', description: 'Publish verified examination results' },
  { code: PERMISSIONS.RESULTS_CORRECT, module: 'results', description: 'Perform audited corrections to published marks' },
  { code: PERMISSIONS.NOTICES_PUBLISH_ALL, module: 'notices', description: 'Publish university-wide and targeted announcements' },
  { code: PERMISSIONS.NOTICES_PUBLISH_COURSE, module: 'notices', description: 'Publish announcements scoped to assigned courses' },
  { code: PERMISSIONS.SETTINGS_MANAGE, module: 'settings', description: 'Manage academic, attendance, and grading configuration' },
  { code: PERMISSIONS.AUDIT_READ, module: 'audit', description: 'View system audit logs' },
  { code: PERMISSIONS.USERS_MANAGE, module: 'users', description: 'Manage user accounts, roles, and password recovery' },
];

export async function seedCoreRbacAndDefaults(client: PrismaClient): Promise<void> {
  // 1. Roles & Permissions
  for (const perm of PERMISSION_META) {
    await client.permission.upsert({
      where: { code: perm.code },
      update: { module: perm.module, description: perm.description },
      create: perm,
    });
  }

  const roleDescriptions: Record<string, { name: string; description: string }> = {
    [ROLES.ADMIN]: { name: 'University Administrator', description: 'Full institutional administration and governance' },
    [ROLES.EXAM_CELL]: { name: 'Examination Controller', description: 'Examination sessions, approvals, schedules, and result publication' },
    [ROLES.FACULTY]: { name: 'Faculty Member', description: 'Assigned classes, attendance recording, and course notices' },
    [ROLES.STUDENT]: { name: 'Student', description: 'Personal academic records, attendance, examinations, and results' },
  };

  for (const [code, meta] of Object.entries(roleDescriptions)) {
    const role = await client.role.upsert({
      where: { code },
      update: { name: meta.name, description: meta.description },
      create: { code, name: meta.name, description: meta.description, isSystem: true },
    });

    const permCodes = ROLE_PERMISSION_MATRIX[code] ?? [];
    const perms = await client.permission.findMany({ where: { code: { in: permCodes } } });
    for (const p of perms) {
      await client.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: p.id } },
        update: {},
        create: { roleId: role.id, permissionId: p.id },
      });
    }
  }

  // 2. System Configuration
  const configs: Array<{ key: string; value: string; description: string }> = [
    { key: 'institution_name', value: 'CampusSync Institute of Technology & Management', description: 'Official institution header name' },
    { key: 'attendance_eligibility_threshold', value: '75', description: 'Minimum attendance percentage required for regular examination eligibility' },
    { key: 'attendance_correction_window_days', value: '7', description: 'Days after class session during which faculty may amend attendance' },
    { key: 'demo_mode', value: String(env.DEMO_MODE), description: 'Marks generated academic documents as demonstration copies' },
  ];
  for (const cfg of configs) {
    await client.systemConfig.upsert({
      where: { key: cfg.key },
      update: { description: cfg.description },
      create: cfg,
    });
  }

  // 3. Grading Rules
  const existingRuleCount = await client.gradingRule.count();
  if (existingRuleCount === 0) {
    await client.gradingRule.createMany({
      data: [
        { name: 'Default 10-Point Scale', minPercentage: 90, maxPercentage: 100, gradeLetter: 'O', gradePoint: 10.0, isPassing: true },
        { name: 'Default 10-Point Scale', minPercentage: 80, maxPercentage: 89.99, gradeLetter: 'A+', gradePoint: 9.0, isPassing: true },
        { name: 'Default 10-Point Scale', minPercentage: 70, maxPercentage: 79.99, gradeLetter: 'A', gradePoint: 8.0, isPassing: true },
        { name: 'Default 10-Point Scale', minPercentage: 60, maxPercentage: 69.99, gradeLetter: 'B+', gradePoint: 7.0, isPassing: true },
        { name: 'Default 10-Point Scale', minPercentage: 50, maxPercentage: 59.99, gradeLetter: 'B', gradePoint: 6.0, isPassing: true },
        { name: 'Default 10-Point Scale', minPercentage: 45, maxPercentage: 49.99, gradeLetter: 'C', gradePoint: 5.0, isPassing: true },
        { name: 'Default 10-Point Scale', minPercentage: 40, maxPercentage: 44.99, gradeLetter: 'P', gradePoint: 4.0, isPassing: true },
        { name: 'Default 10-Point Scale', minPercentage: 0, maxPercentage: 39.99, gradeLetter: 'F', gradePoint: 0.0, isPassing: false },
      ],
    });
  }
}

export async function seedDatabase(client: PrismaClient, options?: { demoPassword?: string }): Promise<void> {
  if (env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error(
      'Refusing to seed shared demonstration accounts in NODE_ENV=production. Use db:bootstrap-admin for production or set ALLOW_DEMO_SEED=true for an isolated demo deployment.',
    );
  }
  if (!env.DEMO_MODE && env.NODE_ENV !== 'test') {
    throw new Error('Refusing to seed demonstration accounts while DEMO_MODE is false.');
  }

  const seedPassword = options?.demoPassword ?? env.DEMO_SEED_PASSWORD;
  if (!seedPassword || seedPassword.length < 12) {
    throw new Error('DEMO_SEED_PASSWORD (>= 12 characters) is required to seed demonstration accounts.');
  }

  await seedCoreRbacAndDefaults(client);

  // Skip synthetic dataset if already seeded
  const existingDeptCount = await client.department.count();
  if (existingDeptCount >= 3) {
    return;
  }

  // 4. Academic Sessions (2)
  const pastSession = await client.academicSession.upsert({
    where: { code: '2025-26' },
    update: {},
    create: {
      code: '2025-26',
      name: 'Academic Session 2025–26',
      startDate: new Date('2025-07-15'),
      endDate: new Date('2026-05-30'),
      isCurrent: false,
      status: RecordStatus.ARCHIVED,
    },
  });

  const currentSession = await client.academicSession.upsert({
    where: { code: '2026-27' },
    update: { isCurrent: true, status: RecordStatus.ACTIVE },
    create: {
      code: '2026-27',
      name: 'Academic Session 2026–27',
      startDate: new Date('2026-07-15'),
      endDate: new Date('2027-05-30'),
      isCurrent: true,
      status: RecordStatus.ACTIVE,
    },
  });

  // 5. Departments (3)
  const deptCs = await client.department.upsert({
    where: { code: 'CS' },
    update: {},
    create: { code: 'CS', name: 'Computer Science & Applications', headName: 'Dr. Meera Sharma' },
  });
  const deptMgmt = await client.department.upsert({
    where: { code: 'MGMT' },
    update: {},
    create: { code: 'MGMT', name: 'Management Studies', headName: 'Prof. Vikram Malhotra' },
  });
  const deptComm = await client.department.upsert({
    where: { code: 'COMM' },
    update: {},
    create: { code: 'COMM', name: 'Commerce & Quantitative Finance', headName: 'Dr. Kavita Iyer' },
  });

  // 6. Programs (4)
  const progSpecs = [
    { code: 'BCA', name: 'Bachelor of Computer Applications', departmentId: deptCs.id, degreeType: DegreeType.UG, totalSemesters: 6 },
    { code: 'MCA', name: 'Master of Computer Applications', departmentId: deptCs.id, degreeType: DegreeType.PG, totalSemesters: 4 },
    { code: 'BBA', name: 'Bachelor of Business Administration', departmentId: deptMgmt.id, degreeType: DegreeType.UG, totalSemesters: 6 },
    { code: 'BCOM', name: 'Bachelor of Commerce (Hons.)', departmentId: deptComm.id, degreeType: DegreeType.UG, totalSemesters: 6 },
  ];

  const programs: Record<string, { id: number; departmentId: number }> = {};
  for (const p of progSpecs) {
    const rec = await client.program.upsert({
      where: { code: p.code },
      update: {},
      create: p,
    });
    programs[p.code] = { id: rec.id, departmentId: rec.departmentId };
  }

  // Semesters & Sections
  const semestersByProg: Record<string, Record<number, number>> = {};
  const sectionsByProgSem: Record<string, number[]> = {};
  for (const p of progSpecs) {
    const progId = programs[p.code]!.id;
    semestersByProg[p.code] = {};
    for (const semNum of [1, 2, 3, 4]) {
      const sem = await client.semester.upsert({
        where: { programId_number: { programId: progId, number: semNum } },
        update: {},
        create: { programId: progId, number: semNum, name: `Semester ${semNum}` },
      });
      semestersByProg[p.code]![semNum] = sem.id;
      if (semNum === 1 || semNum === 3) {
        const secIds: number[] = [];
        for (const secName of ['Section A', 'Section B']) {
          const sec = await client.section.upsert({
            where: {
              semesterId_academicSessionId_name: {
                semesterId: sem.id,
                academicSessionId: currentSession.id,
                name: secName,
              },
            },
            update: {},
            create: {
              programId: progId,
              semesterId: sem.id,
              academicSessionId: currentSession.id,
              name: secName,
              capacity: 45,
            },
          });
          secIds.push(sec.id);
        }
        sectionsByProgSem[`${p.code}-${semNum}`] = secIds;
      }
    }
  }

  // 7. Subjects (18 subjects across 4 programs)
  const subjectSpecs = [
    // BCA Sem 3 (5 subjects)
    { code: 'BCA301', title: 'Database Management Systems', prog: 'BCA', sem: 3, credits: 4 },
    { code: 'BCA302', title: 'Full-Stack Web Engineering', prog: 'BCA', sem: 3, credits: 4 },
    { code: 'BCA303', title: 'Operating Systems Architecture', prog: 'BCA', sem: 3, credits: 4 },
    { code: 'BCA304', title: 'Computer Networks & Security', prog: 'BCA', sem: 3, credits: 3 },
    { code: 'BCA305', title: 'Software Engineering Principles', prog: 'BCA', sem: 3, credits: 3 },
    // BCA Sem 1 (4 subjects)
    { code: 'BCA101', title: 'Programming Fundamentals in C', prog: 'BCA', sem: 1, credits: 4 },
    { code: 'BCA102', title: 'Discrete Mathematics', prog: 'BCA', sem: 1, credits: 4 },
    { code: 'BCA103', title: 'Digital Logic & Computer Org', prog: 'BCA', sem: 1, credits: 3 },
    { code: 'BCA104', title: 'Technical Communication', prog: 'BCA', sem: 1, credits: 2 },
    // MCA Sem 1 (3 subjects)
    { code: 'MCA101', title: 'Advanced Algorithms & Complexity', prog: 'MCA', sem: 1, credits: 4 },
    { code: 'MCA102', title: 'Distributed Cloud Systems', prog: 'MCA', sem: 1, credits: 4 },
    { code: 'MCA103', title: 'Enterprise Data Warehousing', prog: 'MCA', sem: 1, credits: 4 },
    // BBA Sem 1 & 3 (3 subjects)
    { code: 'BBA101', title: 'Principles of Management', prog: 'BBA', sem: 1, credits: 4 },
    { code: 'BBA301', title: 'Corporate Finance & Valuation', prog: 'BBA', sem: 3, credits: 4 },
    { code: 'BBA302', title: 'Operations & Supply Chain', prog: 'BBA', sem: 3, credits: 3 },
    // BCOM Sem 1 & 3 (3 subjects)
    { code: 'BCM101', title: 'Financial Accounting I', prog: 'BCOM', sem: 1, credits: 4 },
    { code: 'BCM301', title: 'Corporate Law & Governance', prog: 'BCOM', sem: 3, credits: 4 },
    { code: 'BCM302', title: 'Taxation & Auditing Practice', prog: 'BCOM', sem: 3, credits: 4 },
  ];

  const subjects: Array<{ id: number; code: string; prog: string; sem: number; credits: number }> = [];
  for (const s of subjectSpecs) {
    const pInfo = programs[s.prog]!;
    const semId = semestersByProg[s.prog]![s.sem]!;
    const rec = await client.subject.upsert({
      where: { code: s.code },
      update: {},
      create: {
        departmentId: pInfo.departmentId,
        programId: pInfo.id,
        semesterId: semId,
        code: s.code,
        title: s.title,
        credits: s.credits,
        maxMarks: 100,
        passingMarks: 40,
      },
    });
    subjects.push({ id: rec.id, code: rec.code, prog: s.prog, sem: s.sem, credits: s.credits });
  }

  // Helper to create user + role
  const roleRows = await client.role.findMany();
  const roleIdByCode = Object.fromEntries(roleRows.map((r) => [r.code, r.id]));
  const sharedHash = hashPassword(seedPassword);

  async function ensureUser(email: string, fullName: string, roleCode: string, phone: string) {
    const existing = await client.user.findUnique({ where: { email } });
    if (existing) return existing;
    const created = await client.user.create({
      data: {
        email,
        fullName,
        phone,
        passwordHash: sharedHash,
        status: UserStatus.ACTIVE,
        roles: {
          create: { roleId: roleIdByCode[roleCode]! },
        },
      },
    });
    return created;
  }

  // 8. Admin & Exam Cell Officers
  const adminUser = await ensureUser('admin@demo.test', 'Academic Administrator', ROLES.ADMIN, '+91-98100-00001');
  const examCellUser = await ensureUser('examcell@demo.test', 'Dr. Rajeshwari Menon', ROLES.EXAM_CELL, '+91-98100-00002');

  // 9. Faculty Members (10)
  const facultySpecs = [
    { email: 'faculty@demo.test', name: 'Dr. Meera Sharma', code: 'FAC-101', dept: deptCs.id, desig: 'Professor & HoD', spec: 'Database Systems', room: 'CS-201' },
    { email: 'faculty2@demo.test', name: 'Prof. Arjun Deshmukh', code: 'FAC-102', dept: deptCs.id, desig: 'Associate Professor', spec: 'Web & Distributed Systems', room: 'CS-204' },
    { email: 'faculty3@demo.test', name: 'Dr. Nidhi Kulkarni', code: 'FAC-103', dept: deptCs.id, desig: 'Assistant Professor', spec: 'Operating Systems', room: 'CS-208' },
    { email: 'faculty4@demo.test', name: 'Prof. Rohan Banerjee', code: 'FAC-104', dept: deptCs.id, desig: 'Assistant Professor', spec: 'Network Security', room: 'CS-212' },
    { email: 'faculty5@demo.test', name: 'Dr. Ananya Sen', code: 'FAC-105', dept: deptCs.id, desig: 'Associate Professor', spec: 'Algorithms & Theory', room: 'CS-215' },
    { email: 'faculty6@demo.test', name: 'Prof. Vikram Malhotra', code: 'FAC-201', dept: deptMgmt.id, desig: 'Professor & HoD', spec: 'Corporate Strategy', room: 'MG-101' },
    { email: 'faculty7@demo.test', name: 'Dr. Priya Nair', code: 'FAC-202', dept: deptMgmt.id, desig: 'Associate Professor', spec: 'Corporate Finance', room: 'MG-105' },
    { email: 'faculty8@demo.test', name: 'Prof. Siddharth Joshi', code: 'FAC-203', dept: deptMgmt.id, desig: 'Assistant Professor', spec: 'Operations Research', room: 'MG-109' },
    { email: 'faculty9@demo.test', name: 'Dr. Kavita Iyer', code: 'FAC-301', dept: deptComm.id, desig: 'Professor & HoD', spec: 'Financial Accounting', room: 'CM-301' },
    { email: 'faculty10@demo.test', name: 'Prof. Devendra Rao', code: 'FAC-302', dept: deptComm.id, desig: 'Assistant Professor', spec: 'Taxation & Law', room: 'CM-304' },
  ];

  const facultyRecords: Array<{ id: number; userId: number; dept: number; code: string }> = [];
  for (let i = 0; i < facultySpecs.length; i++) {
    const f = facultySpecs[i]!;
    const u = await ensureUser(f.email, f.name, ROLES.FACULTY, `+91-98200-${String(i + 1).padStart(5, '0')}`);
    const fac = await client.faculty.upsert({
      where: { employeeCode: f.code },
      update: {},
      create: {
        userId: u.id,
        employeeCode: f.code,
        departmentId: f.dept,
        designation: f.desig,
        specialization: f.spec,
        officeRoom: f.room,
        status: FacultyStatus.ACTIVE,
      },
    });
    facultyRecords.push({ id: fac.id, userId: u.id, dept: f.dept, code: f.code });
  }

  // Faculty Assignments (assign all 18 subjects to faculty in matching departments)
  const csFaculty = facultyRecords.filter((f) => f.dept === deptCs.id);
  const mgmtFaculty = facultyRecords.filter((f) => f.dept === deptMgmt.id);
  const commFaculty = facultyRecords.filter((f) => f.dept === deptComm.id);

  const primaryAssignmentBySubSec: Record<string, number> = {};
  for (let idx = 0; idx < subjects.length; idx++) {
    const sub = subjects[idx]!;
    const secIds = sectionsByProgSem[`${sub.prog}-${sub.sem}`] ?? [];
    const pool =
      sub.prog === 'BCA' || sub.prog === 'MCA'
        ? csFaculty
        : sub.prog === 'BBA'
          ? mgmtFaculty
          : commFaculty;
    const assignedFac = pool[idx % pool.length]!;
    for (const secId of secIds) {
      await client.facultyAssignment.upsert({
        where: {
          facultyId_subjectId_academicSessionId_sectionId: {
            facultyId: assignedFac.id,
            subjectId: sub.id,
            academicSessionId: currentSession.id,
            sectionId: secId,
          },
        },
        update: {},
        create: {
          facultyId: assignedFac.id,
          subjectId: sub.id,
          academicSessionId: currentSession.id,
          sectionId: secId,
        },
      });
      primaryAssignmentBySubSec[`${sub.id}-${secId}`] = assignedFac.id;
    }
  }

  // 10. Timetable Entries (conflict-free slots for BCA Sem 3 Section A & others)
  const slots: Array<{ day: DayOfWeek; start: string; end: string }> = [
    { day: DayOfWeek.MON, start: '09:00', end: '10:00' },
    { day: DayOfWeek.MON, start: '10:15', end: '11:15' },
    { day: DayOfWeek.TUE, start: '09:00', end: '10:00' },
    { day: DayOfWeek.TUE, start: '11:30', end: '12:30' },
    { day: DayOfWeek.WED, start: '10:15', end: '11:15' },
    { day: DayOfWeek.THU, start: '09:00', end: '10:00' },
    { day: DayOfWeek.FRI, start: '11:30', end: '12:30' },
  ];

  const timetableBySubSec: Record<string, number> = {};
  let roomCounter = 1;
  for (const [key, secIds] of Object.entries(sectionsByProgSem)) {
    const [prog, semStr] = key.split('-');
    const semNum = Number(semStr);
    const matchingSubs = subjects.filter((s) => s.prog === prog && s.sem === semNum);
    for (let secIdx = 0; secIdx < secIds.length; secIdx++) {
      const secId = secIds[secIdx]!;
      for (let subIdx = 0; subIdx < matchingSubs.length; subIdx++) {
        const sub = matchingSubs[subIdx]!;
        const slot = slots[(subIdx + secIdx * 2) % slots.length]!;
        const facId = primaryAssignmentBySubSec[`${sub.id}-${secId}`]!;
        const room = `Room ${100 + roomCounter++}`;
        const existingTt = await client.timetableEntry.findFirst({
          where: {
            academicSessionId: currentSession.id,
            sectionId: secId,
            subjectId: sub.id,
          },
        });
        const tt =
          existingTt ??
          (await client.timetableEntry.create({
            data: {
              academicSessionId: currentSession.id,
              sectionId: secId,
              subjectId: sub.id,
              facultyId: facId,
              dayOfWeek: slot.day,
              startTime: slot.start,
              endTime: slot.end,
              room,
            },
          }));
        timetableBySubSec[`${sub.id}-${secId}`] = tt.id;
      }
    }
  }

  // 11. 60 Synthetic Students
  const firstNames = [
    'Aarav', 'Isha', 'Vivaan', 'Ananya', 'Aditya', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Sanya',
    'Ishaan', 'Kritika', 'Pranav', 'Niharika', 'Arnav', 'Tanvi', 'Siddharth', 'Rhea', 'Yash', 'Pooja',
    'Karan', 'Shruti', 'Nikhil', 'Aditi', 'Manav', 'Neha', 'Varun', 'Aishwarya', 'Harsh', 'Sneha',
  ];
  const lastNames = [
    'Singh', 'Verma', 'Patel', 'Sharma', 'Nair', 'Kulkarni', 'Gupta', 'Reddy', 'Mehta', 'Kapoor',
    'Iyer', 'Chatterjee', 'Desai', 'Bansal', 'Joshi', 'Rao', 'Menon', 'Saxena', 'Chopra', 'Mishra',
  ];

  const cohortDistribution: Array<{ prog: string; sem: number; count: number }> = [
    { prog: 'BCA', sem: 3, count: 22 },
    { prog: 'BCA', sem: 1, count: 12 },
    { prog: 'MCA', sem: 1, count: 10 },
    { prog: 'BBA', sem: 3, count: 8 },
    { prog: 'BCOM', sem: 3, count: 8 },
  ];

  const seededStudents: Array<{ id: number; userId: number; prog: string; sem: number; sectionId: number; idx: number }> = [];
  let globalIdx = 0;

  for (const cohort of cohortDistribution) {
    const pInfo = programs[cohort.prog]!;
    const semId = semestersByProg[cohort.prog]![cohort.sem]!;
    const secIds = sectionsByProgSem[`${cohort.prog}-${cohort.sem}`]!;

    for (let j = 0; j < cohort.count; j++) {
      globalIdx++;
      const isPrimaryDemo = globalIdx === 1;
      const isSecondDemo = globalIdx === 2;
      const email = isPrimaryDemo
        ? 'student@demo.test'
        : isSecondDemo
          ? 'student2@demo.test'
          : `student${globalIdx}@demo.test`;
      const fullName = isPrimaryDemo
        ? 'Aarav Singh'
        : isSecondDemo
          ? 'Isha Verma'
          : `${firstNames[globalIdx % firstNames.length]} ${lastNames[(globalIdx * 3) % lastNames.length]}`;
      const enrollmentNumber = `CS-2026-${String(globalIdx).padStart(4, '0')}`;
      const sectionId = secIds[j % secIds.length]!;

      const u = await ensureUser(email, fullName, ROLES.STUDENT, `+91-97100-${String(globalIdx).padStart(5, '0')}`);
      const student = await client.student.upsert({
        where: { enrollmentNumber },
        update: {},
        create: {
          userId: u.id,
          enrollmentNumber,
          departmentId: pInfo.departmentId,
          programId: pInfo.id,
          batchYear: cohort.sem === 3 ? 2025 : 2026,
          currentSemesterId: semId,
          sectionId,
          guardianName: `Parent of ${fullName}`,
          address: `${10 + globalIdx} University Enclave, Academic Sector`,
          academicStatus: AcademicStatus.ACTIVE,
        },
      });
      seededStudents.push({ id: student.id, userId: u.id, prog: cohort.prog, sem: cohort.sem, sectionId, idx: globalIdx });

      // Enroll student in all matching semester subjects
      const cohortSubs = subjects.filter((s) => s.prog === cohort.prog && s.sem === cohort.sem);
      for (const sub of cohortSubs) {
        await client.enrollment.upsert({
          where: {
            studentId_subjectId_academicSessionId: {
              studentId: student.id,
              subjectId: sub.id,
              academicSessionId: currentSession.id,
            },
          },
          update: {},
          create: {
            studentId: student.id,
            subjectId: sub.id,
            academicSessionId: currentSession.id,
            sectionId,
            status: EnrollmentStatus.ACTIVE,
          },
        });
      }
    }
  }

  // 12. Historical Class Sessions & Attendance (for realistic attendance percentages)
  const bca3Subs = subjects.filter((s) => s.prog === 'BCA' && s.sem === 3);
  const bca3SecA = sectionsByProgSem['BCA-3']![0]!;
  const sessionDates = ['2026-11-10', '2026-11-12', '2026-11-16', '2026-11-19', '2026-11-23', '2026-11-26', '2026-11-30', '2026-12-02'];
  const bca3SecAStudents = seededStudents.filter((s) => s.prog === 'BCA' && s.sem === 3 && s.sectionId === bca3SecA);

  for (const sub of bca3Subs) {
    const facId = primaryAssignmentBySubSec[`${sub.id}-${bca3SecA}`]!;
    const ttId = timetableBySubSec[`${sub.id}-${bca3SecA}`] ?? null;
    for (let dIdx = 0; dIdx < sessionDates.length; dIdx++) {
      const dateStr = sessionDates[dIdx]!;
      const cs = await client.classSession.upsert({
        where: {
          subjectId_sectionId_sessionDate_startTime: {
            subjectId: sub.id,
            sectionId: bca3SecA,
            sessionDate: new Date(dateStr),
            startTime: '09:00',
          },
        },
        update: {},
        create: {
          academicSessionId: currentSession.id,
          subjectId: sub.id,
          sectionId: bca3SecA,
          facultyId: facId,
          timetableEntryId: ttId,
          sessionDate: new Date(dateStr),
          startTime: '09:00',
          endTime: '10:00',
          topic: `${sub.code} Lecture ${dIdx + 1}`,
          status: ClassSessionStatus.COMPLETED,
          createdById: facultyRecords[0]!.userId,
        },
      });

      for (const st of bca3SecAStudents) {
        // Student #3 (idx=3) gets low attendance (<75%) to demonstrate eligibility warnings; #1 & #2 get >=87.5%
        const absent = st.idx === 3 ? dIdx < 4 : (st.idx + dIdx) % 7 === 0;
        await client.attendanceRecord.upsert({
          where: { classSessionId_studentId: { classSessionId: cs.id, studentId: st.id } },
          update: {},
          create: {
            classSessionId: cs.id,
            studentId: st.id,
            status: absent ? AttendanceStatus.ABSENT : AttendanceStatus.PRESENT,
            markedById: facultyRecords[0]!.userId,
          },
        });
      }
    }
  }

  // 13. Examination Sessions (1 past with published results, 1 active open)
  const pastExam = await client.examSession.create({
    data: {
      academicSessionId: pastSession.id,
      title: 'Even Semester Examination 2025–26',
      examType: ExamType.REGULAR,
      registrationOpensAt: new Date('2026-03-01'),
      registrationClosesAt: new Date('2026-04-15'),
      minAttendancePercent: 75,
      status: ExamSessionStatus.COMPLETED,
    },
  });

  const openExam = await client.examSession.create({
    data: {
      academicSessionId: currentSession.id,
      title: 'End Semester Examination Dec 2026',
      examType: ExamType.REGULAR,
      registrationOpensAt: new Date('2026-11-15'),
      registrationClosesAt: new Date('2027-01-31'),
      minAttendancePercent: 75,
      status: ExamSessionStatus.OPEN,
    },
  });

  for (const sub of subjects) {
    const pInfo = programs[sub.prog]!;
    const semId = semestersByProg[sub.prog]![sub.sem]!;
    await client.examSubject.create({
      data: {
        examSessionId: openExam.id,
        programId: pInfo.id,
        semesterId: semId,
        subjectId: sub.id,
        maxMarks: 100,
        passingMarks: 40,
      },
    });
  }

  // Schedules for BCA Sem 3 in openExam (first 3 published, rest draft)
  const examDates = ['2027-01-12', '2027-01-15', '2027-01-18', '2027-01-21', '2027-01-24'];
  for (let i = 0; i < bca3Subs.length; i++) {
    const sub = bca3Subs[i]!;
    const published = i < 3;
    await client.examSchedule.create({
      data: {
        examSessionId: openExam.id,
        subjectId: sub.id,
        examDate: new Date(examDates[i]!),
        startTime: '10:00',
        endTime: '13:00',
        room: `Exam Hall ${String.fromCharCode(65 + i)}`,
        status: published ? PublishStatus.PUBLISHED : PublishStatus.DRAFT,
        publishedById: published ? examCellUser.id : null,
        publishedAt: published ? new Date() : null,
      },
    });
  }

  // Applications in different states
  const firstStudent = seededStudents[0]!;
  const thirdStudent = seededStudents[2]!;
  const fifthStudent = seededStudents[4]!;

  const approvedApp = await client.examApplication.create({
    data: {
      examSessionId: openExam.id,
      studentId: firstStudent.id,
      declarationNote: 'All coursework requirements verified for End Semester Examination.',
      attendanceSnapshotPct: 87.5,
      eligibilityMet: true,
      status: ExamApplicationStatus.APPROVED,
      reviewedById: examCellUser.id,
      reviewedAt: new Date(),
    },
  });

  await client.admitCard.create({
    data: {
      examSessionId: openExam.id,
      studentId: firstStudent.id,
      examApplicationId: approvedApp.id,
      serialNumber: `AC-2026-${String(firstStudent.id).padStart(4, '0')}`,
      isDemo: env.DEMO_MODE,
      issuedById: examCellUser.id,
    },
  });

  await client.examApplication.create({
    data: {
      examSessionId: openExam.id,
      studentId: thirdStudent.id,
      declarationNote: 'Requesting consideration despite medical absence.',
      attendanceSnapshotPct: 50.0,
      eligibilityMet: false,
      status: ExamApplicationStatus.REJECTED,
      rejectionReason: 'Attendance (50.0%) is below the required 75% eligibility threshold.',
      reviewedById: examCellUser.id,
      reviewedAt: new Date(),
    },
  });

  await client.examApplication.create({
    data: {
      examSessionId: openExam.id,
      studentId: fifthStudent.id,
      declarationNote: 'Submitting regular examination registration form.',
      attendanceSnapshotPct: 90.0,
      eligibilityMet: true,
      status: ExamApplicationStatus.SUBMITTED,
    },
  });

  // Results (Published in pastExam for student #1 & #2, Draft/Verified in openExam)
  const rules = await client.gradingRule.findMany();
  const brackets = rules.map((r) => ({
    minPercentage: Number(r.minPercentage),
    maxPercentage: Number(r.maxPercentage),
    gradeLetter: r.gradeLetter,
    gradePoint: Number(r.gradePoint),
    isPassing: r.isPassing,
  }));

  const bca1Subs = subjects.filter((s) => s.prog === 'BCA' && s.sem === 1);
  for (const st of seededStudents.slice(0, 4)) {
    for (let i = 0; i < bca1Subs.length; i++) {
      const sub = bca1Subs[i]!;
      const marks = 68 + ((st.idx * 7 + i * 5) % 28);
      const graded = computeGrade(marks, 100, 40, brackets);
      await client.result.create({
        data: {
          examSessionId: pastExam.id,
          studentId: st.id,
          subjectId: sub.id,
          marksObtained: marks,
          maxMarks: 100,
          passingMarks: 40,
          gradeLetter: graded.gradeLetter,
          gradePoint: graded.gradePoint,
          isPass: graded.isPass,
          status: ResultStatus.PUBLISHED,
          enteredById: examCellUser.id,
          verifiedById: examCellUser.id,
          verifiedAt: new Date('2026-06-10'),
          publishedById: examCellUser.id,
          publishedAt: new Date('2026-06-15'),
        },
      });
    }
  }

  // Draft & Verified results in openExam for admin/exam-cell verification demo
  for (let i = 0; i < 2; i++) {
    const sub = bca3Subs[i]!;
    const marks = 78 + i * 6;
    const graded = computeGrade(marks, 100, 40, brackets);
    await client.result.create({
      data: {
        examSessionId: openExam.id,
        studentId: firstStudent.id,
        subjectId: sub.id,
        marksObtained: marks,
        maxMarks: 100,
        passingMarks: 40,
        gradeLetter: graded.gradeLetter,
        gradePoint: graded.gradePoint,
        isPass: graded.isPass,
        status: i === 0 ? ResultStatus.VERIFIED : ResultStatus.DRAFT,
        enteredById: examCellUser.id,
        verifiedById: i === 0 ? examCellUser.id : null,
        verifiedAt: i === 0 ? new Date() : null,
      },
    });
  }

  // 14. Notices
  await client.notice.createMany({
    data: [
      {
        title: 'End Semester Examination Dec 2026 Registration Open',
        body: 'Eligible students with at least 75% recorded attendance may submit their examination application forms through the Examination Centre.',
        targetAudience: NoticeAudience.STUDENT,
        authorId: examCellUser.id,
        status: NoticeStatus.PUBLISHED,
        publishedAt: new Date(),
      },
      {
        title: 'Faculty Attendance Locking Policy Reminder',
        body: 'Class attendance records must be submitted within the session week. Amendments beyond 7 days require Academic Administration approval.',
        targetAudience: NoticeAudience.FACULTY,
        authorId: adminUser.id,
        status: NoticeStatus.PUBLISHED,
        publishedAt: new Date(),
      },
      {
        title: 'BCA301 Database Systems Practical Evaluation Schedule',
        body: 'Lab evaluations for BCA301 Section A and B will be conducted during scheduled lab hours next week. Bring completed ER documentation.',
        targetAudience: NoticeAudience.STUDENT,
        departmentId: deptCs.id,
        subjectId: bca3Subs[0]!.id,
        authorId: facultyRecords[0]!.userId,
        status: NoticeStatus.PUBLISHED,
        publishedAt: new Date(),
      },
      {
        title: 'Academic Calendar 2026–27 Institutional Circular',
        body: 'All departments have transitioned to the centralized CampusSync ERP workspace for timetables, attendance, and examination administration.',
        targetAudience: NoticeAudience.ALL,
        authorId: adminUser.id,
        status: NoticeStatus.PUBLISHED,
        publishedAt: new Date(),
      },
    ],
  });

  await client.auditLog.create({
    data: {
      actorId: adminUser.id,
      actorRole: ROLES.ADMIN,
      action: 'SYSTEM_SEED_COMPLETED',
      entityType: 'System',
      entityId: 'seed',
      detailsJson: {
        departments: 3,
        programs: 4,
        subjects: subjects.length,
        faculty: facultyRecords.length,
        students: seededStudents.length,
      },
    },
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedDatabase(defaultPrisma)
    .then(async () => {
      console.log('CampusSync MySQL seed completed successfully.');
      await defaultPrisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await defaultPrisma.$disconnect();
      process.exit(1);
    });
}
