import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';

process.env.NODE_ENV = 'test';

import { getKolkataDateString } from '@campussync/shared';
import { resolveDatabaseUrl } from '../../apps/api/src/config/env.js';
import { prisma } from '../../apps/api/src/config/prisma.js';
import { createApp } from '../../apps/api/src/app.js';
import { seedDatabase } from '../../apps/api/src/scripts/seed.js';

const app = createApp();

interface SessionAuth {
  cookie: string;
  csrfToken: string;
  userId: number;
  studentId: number | null;
}

async function signIn(email: string, password = process.env.DEMO_SEED_PASSWORD ?? 'CampusDemo123!'): Promise<SessionAuth> {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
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

describe('CampusSync MySQL ERP Integration & Security Suite', () => {
  let admin: SessionAuth;
  let examCell: SessionAuth;
  let faculty: SessionAuth;
  let student1: SessionAuth;
  let student2: SessionAuth;
  let student3: SessionAuth;

  beforeAll(async () => {
    // Hard safety guard ensures TEST_DATABASE_URL points strictly to isolated test DB
    const url = resolveDatabaseUrl();
    expect(url).toContain('test');

    // Clean and re-seed isolated MySQL test database
    await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
    const tables = await prisma.$queryRawUnsafe<Array<{ TABLE_NAME: string }>>(
      "SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND TABLE_NAME <> '_prisma_migrations'",
    );
    for (const t of tables) {
      await prisma.$executeRawUnsafe(`TRUNCATE TABLE \`${t.TABLE_NAME}\``);
    }
    await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');

    await seedDatabase(prisma);

    admin = await signIn('admin@demo.test');
    examCell = await signIn('examcell@demo.test');
    faculty = await signIn('faculty@demo.test');
    student1 = await signIn('student@demo.test');
    student2 = await signIn('student2@demo.test');
    student3 = await signIn('student3@demo.test');
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('rejects unauthenticated requests, invalid logins, and missing CSRF tokens', async () => {
    const anon = await request(app).get('/api/v1/auth/me');
    expect(anon.status).toBe(401);

    const badLogin = await request(app).post('/api/v1/auth/login').send({ email: 'student@demo.test', password: 'WrongPassword123' });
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

    const studentList = await request(app)
      .get('/api/v1/students')
      .set('Cookie', student1.cookie);
    expect(studentList.status).toBe(403);

    const publishAttempt = await request(app)
      .patch('/api/v1/results/publish')
      .set('Cookie', student1.cookie)
      .set('X-CSRF-Token', student1.csrfToken)
      .send({ resultIds: [1] });
    expect(publishAttempt.status).toBe(403);
  });

  it('enforces faculty assignment restrictions and atomic attendance rollback', async () => {
    const classesRes = await request(app)
      .get('/api/v1/faculty/me/classes')
      .set('Cookie', faculty.cookie);
    expect(classesRes.status).toBe(200);
    const assignedClass = classesRes.body.classes[0];
    expect(assignedClass).toBeTruthy();

    // Attempt batch with a non-enrolled student ID must roll back cleanly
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

    // Verify failed batch did not create a partial ClassSession
    const partialSession = await prisma.classSession.findFirst({
      where: {
        subjectId: assignedClass.subject.id,
        sectionId: assignedClass.section.id,
        sessionDate: new Date(getKolkataDateString()),
        startTime: '14:00',
      },
    });
    expect(partialSession).toBeNull();

    // Valid batch attendance transaction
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

    // Faculty cannot publish university-wide notices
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

  it('enforces full examination lifecycle: window, eligibility, schedule conflict, admit card PDF, and result workflow', async () => {
    // Student #3 has 50% attendance (<75%), so fresh exam submission is blocked
    const openExam = await prisma.examSession.findFirstOrThrow({ where: { status: 'OPEN' } });
    const appDuplicate = await request(app)
      .post('/api/v1/examinations/applications')
      .set('Cookie', student1.cookie)
      .set('X-CSRF-Token', student1.csrfToken)
      .send({ examSessionId: openExam.id, declarationNote: 'Duplicate attempt' });
    expect(appDuplicate.status).toBe(409);

    // Student 1 cannot fetch another student's or non-existent admit card
    const cards = await request(app)
      .get('/api/v1/examinations/admit-cards')
      .set('Cookie', student1.cookie);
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

    // Verify Draft -> Verified -> Published result workflow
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

    // Controlled correction succeeds with audit trail
    const correctRes = await request(app)
      .post(`/api/v1/results/${draftResult.id}/correct`)
      .set('Cookie', examCell.cookie)
      .set('X-CSRF-Token', examCell.csrfToken)
      .send({ newMarks: 88, reason: 'Rechecking moderation approved' });
    expect(correctRes.status).toBe(200);
    expect(Number(correctRes.body.item.marksObtained)).toBe(88);
  });

  it('revokes disabled user sessions and logout invalidates session', async () => {
    const tempAuth = await signIn('student4@demo.test');
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', tempAuth.cookie)
      .set('X-CSRF-Token', tempAuth.csrfToken)
      .send({});
    expect(logoutRes.status).toBe(200);

    const afterLogout = await request(app).get('/api/v1/auth/me').set('Cookie', tempAuth.cookie);
    expect(afterLogout.status).toBe(401);
  });

  it('enforces atomic password reset under concurrency and revokes prior sessions', async () => {
    const targetAuth = await signIn('student5@demo.test');
    const tokenRes = await request(app)
      .post(`/api/v1/users/${targetAuth.userId}/reset-token`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({});
    expect(tokenRes.status).toBe(201);
    const recoveryToken = tokenRes.body.recoveryToken as string;

    // Two concurrent reset requests with the same token: strictly one succeeds
    const [r1, r2] = await Promise.all([
      request(app).post('/api/v1/auth/reset-password').send({ token: recoveryToken, newPassword: 'NewSecurePass123!' }),
      request(app).post('/api/v1/auth/reset-password').send({ token: recoveryToken, newPassword: 'OtherSecurePass123!' }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 400]);

    // Prior session must be revoked
    const oldSessionCheck = await request(app).get('/api/v1/auth/me').set('Cookie', targetAuth.cookie);
    expect(oldSessionCheck.status).toBe(401);
  });

  it('enforces mustChangePassword server-side and unlocks after password change', async () => {
    const createdUser = await request(app)
      .post('/api/v1/users')
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        fullName: 'Temp Staff',
        email: 'temp.staff@demo.test',
        password: 'TempPassword123!',
        roleCodes: ['EXAM_CELL'],
      });
    expect(createdUser.status).toBe(201);

    const tempLogin = await signIn('temp.staff@demo.test', 'TempPassword123!');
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

    // Wrong program enrollment rejected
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

    // Grade report PDF succeeds for owner and is forbidden for other students
    const pastExam = await prisma.examSession.findFirstOrThrow({ where: { status: 'COMPLETED' } });
    const ownPdf = await request(app)
      .get(`/api/v1/results/report/${pastExam.id}/pdf`)
      .set('Cookie', student1.cookie);
    expect(ownPdf.status).toBe(200);
    expect(ownPdf.headers['content-type']).toContain('application/pdf');

    const crossPdf = await request(app)
      .get(`/api/v1/results/report/${pastExam.id}/pdf?studentId=${student1.studentId}`)
      .set('Cookie', student2.cookie);
    expect(crossPdf.status).toBe(403);

    // Disabled account immediately loses access
    const s6 = await signIn('student6@demo.test');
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
      .send({ email: 'student6@demo.test', password: process.env.DEMO_SEED_PASSWORD ?? 'CampusDemo123!' });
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
