import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';

process.env.NODE_ENV = 'test';

import { getKolkataDateString } from '@campussync/shared';
import { resolveDatabaseUrl } from '../../apps/api/src/config/env.js';
import { prisma } from '../../apps/api/src/config/prisma.js';
import { createApp } from '../../apps/api/src/app.js';
import { bootstrapInitialAdmin } from '../../apps/api/src/scripts/bootstrap-admin.js';
import { initializeSystemConfig } from '../../apps/api/src/scripts/system-init.js';
import { seedTestFixtures, TEST_FIXTURE_PASSWORD, truncateTestDatabase } from '../fixtures/seed-test-db.js';

const app = createApp();

interface SessionAuth {
  cookie: string;
  csrfToken: string;
  userId: number;
  studentId: number | null;
}

async function signIn(identifier: string, password = TEST_FIXTURE_PASSWORD): Promise<SessionAuth> {
  const res = await request(app).post('/api/v1/auth/login').send({ identifier, password });
  expect(res.status).toBe(200);
  const setCookie = res.headers['set-cookie']?.[0];
  expect(setCookie).toBeTruthy();
  return {
    cookie: setCookie!.split(';')[0]!,
    csrfToken: res.body.csrfToken,
    userId: res.body.user.id,
    studentId: res.body.user.studentId,
  };
}

describe('Clean Installation, Bootstrap, and Username Auth (Isolated Test DB)', () => {
  beforeAll(async () => {
    const url = resolveDatabaseUrl();
    expect(url.toLowerCase()).toContain('test');
    await truncateTestDatabase(prisma);
  });

  it('initializes clean system config without synthetic data and enforces local-only weak bootstrap guardrails', async () => {
    await initializeSystemConfig(prisma);

    const [roleCount, permCount, userCount, studentCount, facultyCount, deptCount, examCount] = await Promise.all([
      prisma.role.count(),
      prisma.permission.count(),
      prisma.user.count(),
      prisma.student.count(),
      prisma.faculty.count(),
      prisma.department.count(),
      prisma.examSession.count(),
    ]);
    expect(roleCount).toBe(4);
    expect(permCount).toBe(19);
    expect(userCount).toBe(0);
    expect(studentCount).toBe(0);
    expect(facultyCount).toBe(0);
    expect(deptCount).toBe(0);
    expect(examCount).toBe(0);

    // Reject weak initial password when local bootstrap is disabled or in production
    await expect(
      bootstrapInitialAdmin(prisma, {
        username: 'admin',
        email: 'admin@campussync.local',
        password: '1234',
        allowLocalWeakPassword: false,
        host: '127.0.0.1',
        nodeEnv: 'development',
      }),
    ).rejects.toThrow(/Weak initial administrator password/);

    await expect(
      bootstrapInitialAdmin(prisma, {
        username: 'admin',
        email: 'admin@campussync.local',
        password: '1234',
        allowLocalWeakPassword: true,
        host: '127.0.0.1',
        nodeEnv: 'production',
      }),
    ).rejects.toThrow(/Weak initial administrator password/);

    // Explicit local bootstrap succeeds once, hashes password, and sets mustChangePassword=true
    const firstBoot = await bootstrapInitialAdmin(prisma, {
      username: 'admin',
      email: 'admin@campussync.local',
      fullName: 'Administrator',
      password: '1234',
      allowLocalWeakPassword: true,
      host: '127.0.0.1',
      nodeEnv: 'development',
    });
    expect(firstBoot.created).toBe(true);

    const adminRow = await prisma.user.findUniqueOrThrow({ where: { username: 'admin' } });
    expect(adminRow.passwordHash).not.toBe('1234');
    expect(adminRow.passwordHash.split(':')).toHaveLength(2);
    expect(adminRow.mustChangePassword).toBe(true);

    // Repeated execution never duplicates administrator or overwrites password
    const secondBoot = await bootstrapInitialAdmin(prisma, {
      username: 'admin',
      email: 'admin@campussync.local',
      password: 'DifferentPassword123!',
      allowLocalWeakPassword: true,
      host: '127.0.0.1',
      nodeEnv: 'development',
    });
    expect(secondBoot.created).toBe(false);
    expect(await prisma.user.count()).toBe(1);
    expect((await prisma.user.findUniqueOrThrow({ where: { username: 'admin' } })).passwordHash).toBe(
      adminRow.passwordHash,
    );
  });

  it('logs in via username admin, enforces password change, shows zero dashboard metrics, prevents duplicate usernames, and creates accounts from scratch', async () => {
    const adminSession = await signIn('admin', '1234');

    const blockedDashboard = await request(app).get('/api/v1/academic/admin-summary').set('Cookie', adminSession.cookie);
    expect(blockedDashboard.status).toBe(403);
    expect(blockedDashboard.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const rotated = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Cookie', adminSession.cookie)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({ currentPassword: '1234', newPassword: 'AdminRotatedPass123!' });
    expect(rotated.status).toBe(200);

    // Empty dashboard metrics must all be exact 0s
    const emptySummary = await request(app).get('/api/v1/academic/admin-summary').set('Cookie', adminSession.cookie);
    expect(emptySummary.status).toBe(200);
    expect(emptySummary.body.counts).toMatchObject({
      activeStudents: 0,
      activeFaculty: 0,
      activeDepartments: 0,
      activePrograms: 0,
      activeSessions: 0,
      activeSections: 0,
      activeSubjects: 0,
      pendingExamApps: 0,
      openExams: 0,
      unpublishedResults: 0,
    });

    // Duplicate username rejected with 409
    const dupUser = await request(app)
      .post('/api/v1/users')
      .set('Cookie', adminSession.cookie)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({
        username: 'admin',
        fullName: 'Duplicate Admin',
        email: 'dup.admin@university.edu',
        password: 'StrongPassword123!',
        roleCodes: ['EXAM_CELL'],
      });
    expect(dupUser.status).toBe(409);

    // Clean setup flow from empty DB: session -> dept -> program -> section -> subject -> faculty -> student
    const sesRes = await request(app)
      .post('/api/v1/academic/sessions')
      .set('Cookie', adminSession.cookie)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({ code: '2026-27', name: 'Session 2026-27', startDate: '2026-07-01', endDate: '2027-05-31', isCurrent: true });
    expect(sesRes.status).toBe(201);

    const deptRes = await request(app)
      .post('/api/v1/academic/departments')
      .set('Cookie', adminSession.cookie)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({ code: 'ENG', name: 'Engineering' });
    expect(deptRes.status).toBe(201);

    const progRes = await request(app)
      .post('/api/v1/academic/programs')
      .set('Cookie', adminSession.cookie)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({ departmentId: deptRes.body.item.id, code: 'BTECH', name: 'B.Tech CSE', degreeType: 'UG', totalSemesters: 8 });
    expect(progRes.status).toBe(201);

    const semRes = await request(app)
      .get(`/api/v1/academic/semesters?programId=${progRes.body.item.id}`)
      .set('Cookie', adminSession.cookie);
    const sem1Id = semRes.body.items[0].id as number;

    const secRes = await request(app)
      .post('/api/v1/academic/sections')
      .set('Cookie', adminSession.cookie)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({
        academicSessionId: sesRes.body.item.id,
        programId: progRes.body.item.id,
        semesterId: sem1Id,
        name: 'Section A',
        capacity: 60,
      });
    expect(secRes.status).toBe(201);

    const subRes = await request(app)
      .post('/api/v1/academic/subjects')
      .set('Cookie', adminSession.cookie)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({
        departmentId: deptRes.body.item.id,
        programId: progRes.body.item.id,
        semesterId: sem1Id,
        code: 'ENG101',
        title: 'Engineering Computing',
        credits: 4,
      });
    expect(subRes.status).toBe(201);

    const facRes = await request(app)
      .post('/api/v1/faculty')
      .set('Cookie', adminSession.cookie)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({
        username: 'clean.fac',
        fullName: 'Dr. Clean Faculty',
        email: 'clean.fac@university.edu',
        employeeCode: 'FAC-CLEAN-1',
        departmentId: deptRes.body.item.id,
        designation: 'Assistant Professor',
        password: 'FacultyInitPass123!',
      });
    expect(facRes.status).toBe(201);

    const stuRes = await request(app)
      .post('/api/v1/students')
      .set('Cookie', adminSession.cookie)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({
        username: 'clean.stu',
        fullName: 'Clean Student',
        email: 'clean.stu@university.edu',
        enrollmentNumber: 'ENG-2026-0001',
        departmentId: deptRes.body.item.id,
        programId: progRes.body.item.id,
        currentSemesterId: sem1Id,
        sectionId: secRes.body.item.id,
        batchYear: 2026,
        password: 'StudentInitPass123!',
      });
    expect(stuRes.status).toBe(201);

    // Authenticate newly created faculty and student by username
    const facLogin = await signIn('clean.fac', 'FacultyInitPass123!');
    expect(facLogin.userId).toBeTruthy();
    const stuLogin = await signIn('clean.stu', 'StudentInitPass123!');
    expect(stuLogin.studentId).toBeTruthy();
  });
});

describe('CampusSync MySQL ERP Integration & Security Suite (Isolated Fixture DB)', () => {
  let admin: SessionAuth;
  let examCell: SessionAuth;
  let faculty: SessionAuth;
  let student1: SessionAuth;
  let student2: SessionAuth;

  beforeAll(async () => {
    const url = resolveDatabaseUrl();
    expect(url.toLowerCase()).toContain('test');

    await truncateTestDatabase(prisma);
    await seedTestFixtures(prisma);

    admin = await signIn('admin.fixture');
    examCell = await signIn('examcell@fixture.test');
    faculty = await signIn('faculty.fixture');
    student1 = await signIn('student.fixture');
    student2 = await signIn('student2@fixture.test');
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('rejects unauthenticated requests, invalid logins, and missing CSRF tokens', async () => {
    const anon = await request(app).get('/api/v1/auth/me');
    expect(anon.status).toBe(401);

    const badLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'student.fixture', password: 'WrongPassword123' });
    expect(badLogin.status).toBe(401);

    const noCsrf = await request(app)
      .post('/api/v1/notices')
      .set('Cookie', admin.cookie)
      .send({ title: 'Test', body: 'Missing CSRF', targetAudience: 'ALL' });
    expect(noCsrf.status).toBe(403);
  });

  it('enforces student record isolation and prevents student privilege escalation', async () => {
    const otherProfile = await request(app)
      .get(`/api/v1/students/${student2.studentId}`)
      .set('Cookie', student1.cookie);
    expect(otherProfile.status).toBe(403);

    const studentList = await request(app).get('/api/v1/students').set('Cookie', student1.cookie);
    expect(studentList.status).toBe(403);

    const publishAttempt = await request(app)
      .patch('/api/v1/results/publish')
      .set('Cookie', student1.cookie)
      .set('X-CSRF-Token', student1.csrfToken)
      .send({ resultIds: [1] });
    expect(publishAttempt.status).toBe(403);
  });

  it('enforces faculty assignment restrictions and atomic attendance rollback', async () => {
    const classesRes = await request(app).get('/api/v1/faculty/me/classes').set('Cookie', faculty.cookie);
    expect(classesRes.status).toBe(200);
    const assignedClass = classesRes.body.classes[0];
    expect(assignedClass).toBeTruthy();

    const badBatch = await request(app)
      .post('/api/v1/attendance/batch')
      .set('Cookie', faculty.cookie)
      .set('X-CSRF-Token', faculty.csrfToken)
      .send({
        academicSessionId: assignedClass.academicSession.id,
        subjectId: assignedClass.subject.id,
        sectionId: assignedClass.section.id,
        sessionDate: getKolkataDateString(),
        startTime: '14:00',
        endTime: '15:00',
        records: [
          { studentId: assignedClass.students[0].studentId, status: 'PRESENT' },
          { studentId: 999999, status: 'ABSENT' },
        ],
      });
    expect(badBatch.status).toBe(400);

    const partialSession = await prisma.classSession.findFirst({
      where: {
        subjectId: assignedClass.subject.id,
        sectionId: assignedClass.section.id,
        sessionDate: new Date(getKolkataDateString()),
        startTime: '14:00',
      },
    });
    expect(partialSession).toBeNull();

    const goodBatch = await request(app)
      .post('/api/v1/attendance/batch')
      .set('Cookie', faculty.cookie)
      .set('X-CSRF-Token', faculty.csrfToken)
      .send({
        academicSessionId: assignedClass.academicSession.id,
        subjectId: assignedClass.subject.id,
        sectionId: assignedClass.section.id,
        sessionDate: getKolkataDateString(),
        startTime: '14:00',
        endTime: '15:00',
        topic: 'Indexing & B-Trees',
        records: assignedClass.students.map((s: { studentId: number }) => ({
          studentId: s.studentId,
          status: 'PRESENT',
        })),
      });
    expect(goodBatch.status).toBe(201);
    expect(goodBatch.body.totalCount).toBe(assignedClass.students.length);

    const wideNotice = await request(app)
      .post('/api/v1/notices')
      .set('Cookie', faculty.cookie)
      .set('X-CSRF-Token', faculty.csrfToken)
      .send({ title: 'Campus Holiday', body: 'Unauthorized notice', targetAudience: 'ALL' });
    expect(wideNotice.status).toBe(403);
  });

  it('prevents timetable room/faculty/section overlap conflicts', async () => {
    const existing = await prisma.timetableEntry.findFirstOrThrow();
    const conflictRes = await request(app)
      .post('/api/v1/academic/timetables')
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        academicSessionId: existing.academicSessionId,
        sectionId: existing.sectionId,
        subjectId: existing.subjectId,
        facultyId: existing.facultyId,
        dayOfWeek: existing.dayOfWeek,
        startTime: existing.startTime,
        endTime: existing.endTime,
        room: existing.room,
      });
    expect(conflictRes.status).toBe(409);
  });

  it('enforces full examination lifecycle: window, eligibility, admit card PDF, and result workflow', async () => {
    const openExam = await prisma.examSession.findFirstOrThrow({ where: { status: 'OPEN' } });
    const appDuplicate = await request(app)
      .post('/api/v1/examinations/applications')
      .set('Cookie', student1.cookie)
      .set('X-CSRF-Token', student1.csrfToken)
      .send({ examSessionId: openExam.id, declarationNote: 'Duplicate attempt' });
    expect(appDuplicate.status).toBe(409);

    const cards = await request(app).get('/api/v1/examinations/admit-cards').set('Cookie', student1.cookie);
    expect(cards.status).toBe(200);
    expect(cards.body.items.length).toBeGreaterThan(0);

    const cardPdf = await request(app)
      .get(`/api/v1/examinations/admit-cards/${cards.body.items[0].id}/pdf`)
      .set('Cookie', student1.cookie);
    expect(cardPdf.status).toBe(200);
    expect(cardPdf.headers['content-type']).toContain('application/pdf');

    const cardBlockedForOther = await request(app)
      .get(`/api/v1/examinations/admit-cards/${cards.body.items[0].id}/pdf`)
      .set('Cookie', student2.cookie);
    expect(cardBlockedForOther.status).toBe(403);

    const draftResult = await prisma.result.findFirstOrThrow({ where: { status: 'DRAFT' } });
    const prematurePublish = await request(app)
      .patch('/api/v1/results/publish')
      .set('Cookie', examCell.cookie)
      .set('X-CSRF-Token', examCell.csrfToken)
      .send({ resultIds: [draftResult.id] });
    expect(prematurePublish.status).toBe(409);

    const verifyRes = await request(app)
      .patch('/api/v1/results/verify')
      .set('Cookie', examCell.cookie)
      .set('X-CSRF-Token', examCell.csrfToken)
      .send({ resultIds: [draftResult.id] });
    expect(verifyRes.status).toBe(200);

    const publishRes = await request(app)
      .patch('/api/v1/results/publish')
      .set('Cookie', examCell.cookie)
      .set('X-CSRF-Token', examCell.csrfToken)
      .send({ resultIds: [draftResult.id] });
    expect(publishRes.status).toBe(200);

    const correctRes = await request(app)
      .post(`/api/v1/results/${draftResult.id}/correct`)
      .set('Cookie', examCell.cookie)
      .set('X-CSRF-Token', examCell.csrfToken)
      .send({ newMarks: 88, reason: 'Rechecking moderation approved' });
    expect(correctRes.status).toBe(200);
    expect(Number(correctRes.body.item.marksObtained)).toBe(88);
  });

  it('revokes sessions cleanly on logout and atomic password reset', async () => {
    const tempAuth = await signIn('student4.fixture');
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', tempAuth.cookie)
      .set('X-CSRF-Token', tempAuth.csrfToken)
      .send({});
    expect(logoutRes.status).toBe(200);

    const afterLogout = await request(app).get('/api/v1/auth/me').set('Cookie', tempAuth.cookie);
    expect(afterLogout.status).toBe(401);

    const targetAuth = await signIn('student5.fixture');
    const tokenRes = await request(app)
      .post(`/api/v1/users/${targetAuth.userId}/reset-token`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({});
    expect(tokenRes.status).toBe(201);
    const recoveryToken = tokenRes.body.recoveryToken as string;

    const [r1, r2] = await Promise.all([
      request(app).post('/api/v1/auth/reset-password').send({ token: recoveryToken, newPassword: 'NewSecurePass123!' }),
      request(app).post('/api/v1/auth/reset-password').send({ token: recoveryToken, newPassword: 'OtherSecurePass123!' }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 400]);

    const oldSessionCheck = await request(app).get('/api/v1/auth/me').set('Cookie', targetAuth.cookie);
    expect(oldSessionCheck.status).toBe(401);
  });

  it('enforces mustChangePassword server-side and unlocks after password change', async () => {
    const createdUser = await request(app)
      .post('/api/v1/users')
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        username: 'temp.staff.test',
        fullName: 'Temp Staff',
        email: 'temp.staff@fixture.test',
        password: 'TempPassword123!',
        roleCodes: ['EXAM_CELL'],
      });
    expect(createdUser.status).toBe(201);

    const tempLogin = await signIn('temp.staff.test', 'TempPassword123!');
    const blockedReq = await request(app).get('/api/v1/notices').set('Cookie', tempLogin.cookie);
    expect(blockedReq.status).toBe(403);
    expect(blockedReq.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const changeRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Cookie', tempLogin.cookie)
      .set('X-CSRF-Token', tempLogin.csrfToken)
      .send({ currentPassword: 'TempPassword123!', newPassword: 'UpdatedStaffPass123!' });
    expect(changeRes.status).toBe(200);

    const allowedReq = await request(app).get('/api/v1/notices').set('Cookie', tempLogin.cookie);
    expect(allowedReq.status).toBe(200);
  });

  it('prevents concurrent duplicate application review, wrong-program enrollment, and unauthorized grade PDF access', async () => {
    const submittedApp = await prisma.examApplication.findFirstOrThrow({ where: { status: 'SUBMITTED' } });
    const [rev1, rev2] = await Promise.all([
      request(app)
        .patch(`/api/v1/examinations/applications/${submittedApp.id}/review`)
        .set('Cookie', examCell.cookie)
        .set('X-CSRF-Token', examCell.csrfToken)
        .send({ status: 'APPROVED' }),
      request(app)
        .patch(`/api/v1/examinations/applications/${submittedApp.id}/review`)
        .set('Cookie', examCell.cookie)
        .set('X-CSRF-Token', examCell.csrfToken)
        .send({ status: 'REJECTED', rejectionReason: 'Concurrent conflict test' }),
    ]);
    expect([rev1.status, rev2.status].sort()).toEqual([200, 409]);

    const mcaSub = await prisma.subject.findFirstOrThrow({ where: { code: 'MCA101' } });
    const bcaStudent = await prisma.student.findFirstOrThrow({ where: { id: student1.studentId! } });
    const badEnroll = await request(app)
      .post('/api/v1/academic/enrollments')
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        studentId: bcaStudent.id,
        subjectId: mcaSub.id,
        academicSessionId: (await prisma.academicSession.findFirstOrThrow({ where: { isCurrent: true } })).id,
        sectionId: bcaStudent.sectionId,
      });
    expect(badEnroll.status).toBe(400);

    const pastExam = await prisma.examSession.findFirstOrThrow({ where: { status: 'COMPLETED' } });
    const ownPdf = await request(app).get(`/api/v1/results/report/${pastExam.id}/pdf`).set('Cookie', student1.cookie);
    expect(ownPdf.status).toBe(200);
    expect(ownPdf.headers['content-type']).toContain('application/pdf');

    const crossPdf = await request(app)
      .get(`/api/v1/results/report/${pastExam.id}/pdf?studentId=${student1.studentId}`)
      .set('Cookie', student2.cookie);
    expect(crossPdf.status).toBe(403);

    const s6 = await signIn('student6.fixture');
    const deactivateRes = await request(app)
      .patch(`/api/v1/users/${s6.userId}/status`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ status: 'INACTIVE' });
    expect(deactivateRes.status).toBe(200);

    const blockedAfterDeactivate = await request(app).get('/api/v1/auth/me').set('Cookie', s6.cookie);
    expect(blockedAfterDeactivate.status).toBe(401);

    const freshLoginDisabled = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'student6.fixture', password: TEST_FIXTURE_PASSWORD });
    expect(freshLoginDisabled.status).toBe(403);
  });

  it('serializes concurrent timetable and examination schedule creations to prevent overlap conflicts', async () => {
    const session = await prisma.academicSession.findFirstOrThrow({ where: { isCurrent: true } });
    const section = await prisma.section.findFirstOrThrow();
    const subjects = await prisma.subject.findMany({ where: { programId: section.programId, semesterId: section.semesterId }, take: 2 });
    const facultyRows = await prisma.faculty.findMany({ take: 2 });

    const [t1, t2] = await Promise.all([
      request(app)
        .post('/api/v1/academic/timetables')
        .set('Cookie', admin.cookie)
        .set('X-CSRF-Token', admin.csrfToken)
        .send({
          academicSessionId: session.id,
          sectionId: section.id,
          subjectId: subjects[0]!.id,
          facultyId: facultyRows[0]!.id,
          dayOfWeek: 'SAT',
          startTime: '15:00',
          endTime: '16:00',
          room: 'Lab-Concurrent-1',
        }),
      request(app)
        .post('/api/v1/academic/timetables')
        .set('Cookie', admin.cookie)
        .set('X-CSRF-Token', admin.csrfToken)
        .send({
          academicSessionId: session.id,
          sectionId: section.id,
          subjectId: subjects[1]!.id,
          facultyId: facultyRows[1]!.id,
          dayOfWeek: 'SAT',
          startTime: '15:30',
          endTime: '16:30',
          room: 'Lab-Concurrent-1',
        }),
    ]);
    expect([t1.status, t2.status].sort()).toEqual([201, 409]);

    const openExam = await prisma.examSession.findFirstOrThrow({ where: { status: 'OPEN' } });
    const otherSubs = await prisma.subject.findMany({
      where: { examSchedules: { none: { examSessionId: openExam.id } } },
      take: 2,
    });
    const [e1, e2] = await Promise.all([
      request(app)
        .post('/api/v1/examinations/schedules')
        .set('Cookie', examCell.cookie)
        .set('X-CSRF-Token', examCell.csrfToken)
        .send({
          examSessionId: openExam.id,
          subjectId: otherSubs[0]!.id,
          examDate: '2027-02-10',
          startTime: '10:00',
          endTime: '13:00',
          room: 'Concurrent-Hall-Z',
        }),
      request(app)
        .post('/api/v1/examinations/schedules')
        .set('Cookie', examCell.cookie)
        .set('X-CSRF-Token', examCell.csrfToken)
        .send({
          examSessionId: openExam.id,
          subjectId: otherSubs[1]!.id,
          examDate: '2027-02-10',
          startTime: '11:00',
          endTime: '14:00',
          room: 'Concurrent-Hall-Z',
        }),
    ]);
    expect([e1.status, e2.status].sort()).toEqual([201, 409]);
  });
});
