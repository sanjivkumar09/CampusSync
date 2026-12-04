import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { PERMISSIONS, ROLES } from '@campussync/shared';
import { prisma as defaultPrisma } from '../config/prisma.js';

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

const DEFAULT_SYSTEM_CONFIGS: Array<{ key: string; value: string; description: string }> = [
  { key: 'institution_name', value: 'CampusSync University', description: 'Official institution header name (configurable default)' },
  { key: 'attendance_eligibility_threshold', value: '75', description: 'Configurable default minimum attendance percentage for regular examination eligibility' },
  { key: 'attendance_correction_window_days', value: '7', description: 'Configurable default days after class session during which faculty may amend attendance' },
];

export async function initializeSystemConfig(client: PrismaClient): Promise<void> {
  // 1. Essential Roles & Permissions
  for (const perm of PERMISSION_META) {
    await client.permission.upsert({
      where: { code: perm.code },
      update: { module: perm.module, description: perm.description },
      create: perm,
    });
  }

  const roleDescriptions: Record<string, { name: string; description: string }> = {
    [ROLES.ADMIN]: { name: 'Administrator', description: 'Full institutional administration and governance' },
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

  // 2. Essential Configurable System Defaults (never creates synthetic academic records or demo flags)
  await client.systemConfig.deleteMany({ where: { key: 'demo_mode' } });
  for (const cfg of DEFAULT_SYSTEM_CONFIGS) {
    await client.systemConfig.upsert({
      where: { key: cfg.key },
      update: { description: cfg.description },
      create: cfg,
    });
  }

  // 3. Default Configurable Grading Scale (created only if empty; administrator may customize via Settings)
  const existingRuleCount = await client.gradingRule.count();
  if (existingRuleCount === 0) {
    await client.gradingRule.createMany({
      data: [
        { name: 'System Default 10-Point Scale (Configurable)', minPercentage: 90, maxPercentage: 100, gradeLetter: 'O', gradePoint: 10.0, isPassing: true },
        { name: 'System Default 10-Point Scale (Configurable)', minPercentage: 80, maxPercentage: 89.99, gradeLetter: 'A+', gradePoint: 9.0, isPassing: true },
        { name: 'System Default 10-Point Scale (Configurable)', minPercentage: 70, maxPercentage: 79.99, gradeLetter: 'A', gradePoint: 8.0, isPassing: true },
        { name: 'System Default 10-Point Scale (Configurable)', minPercentage: 60, maxPercentage: 69.99, gradeLetter: 'B+', gradePoint: 7.0, isPassing: true },
        { name: 'System Default 10-Point Scale (Configurable)', minPercentage: 50, maxPercentage: 59.99, gradeLetter: 'B', gradePoint: 6.0, isPassing: true },
        { name: 'System Default 10-Point Scale (Configurable)', minPercentage: 45, maxPercentage: 49.99, gradeLetter: 'C', gradePoint: 5.0, isPassing: true },
        { name: 'System Default 10-Point Scale (Configurable)', minPercentage: 40, maxPercentage: 44.99, gradeLetter: 'P', gradePoint: 4.0, isPassing: true },
        { name: 'System Default 10-Point Scale (Configurable)', minPercentage: 0, maxPercentage: 39.99, gradeLetter: 'F', gradePoint: 0.0, isPassing: false },
      ],
    });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  initializeSystemConfig(defaultPrisma)
    .then(async () => {
      console.log('CampusSync system configuration initialized (roles, permissions, and defaults only).');
      await defaultPrisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('System initialization failed:', err);
      await defaultPrisma.$disconnect();
      process.exit(1);
    });
}
