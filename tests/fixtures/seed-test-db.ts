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
import { computeGrade, deriveUsername, PERMISSIONS, ROLES } from '@campussync/shared';
import { resolveDatabaseUrl } from '../../apps/api/src/config/env.js';
import { initializeSystemConfig } from '../../apps/api/src/scripts/system-init.js';
import { hashPassword } from '../../apps/api/src/utils/password.js';

export const TEST_FIXTURE_PASSWORD = process.env.TEST_FIXTURE_PASSWORD ?? 'TestFixturePass123!';

export async function truncateTestDatabase(client: PrismaClient): Promise<void> {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('truncateTestDatabase is restricted strictly to NODE_ENV=test.');
  }
  const url = resolveDatabaseUrl();
  if (!url.toLowerCase().includes('test')) {
    throw new Error('Refusing to truncate a non-test database.');
  }

  await client.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
  try {
    const tables = await client.$queryRawUnsafe<Array<{ TABLE_NAME: string }>>(
      "SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema = DATABASE() AND TABLE_NAME <> '_prisma_migrations'",
    );
    for (const t of tables) {
      await client.$executeRawUnsafe(`TRUNCATE TABLE \`${t.TABLE_NAME}\``);
    }
  } finally {
    await client.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
  }
}

export async function seedTestFixtures(client: PrismaClient): Promise<void> {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('seedTestFixtures is restricted strictly to NODE_ENV=test.');
  }
  const url = resolveDatabaseUrl();
  if (!url.toLowerCase().includes('test')) {
    throw new Error('Refusing to seed test fixtures into a non-test database.');
  }

  await initializeSystemConfig(client);

  const pastSession = await client.academicSession.upsert({
    where: { code: '2025-26' },
    update: {},
    create: {
      code: '2025-26',
      name: 'Academic Session 2025-26',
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
      name: 'Academic Session 2026-27',
      startDate: new Date('2026-07-15'),
      endDate: new Date('2027-05-30'),
      isCurrent: true,
      status: RecordStatus.ACTIVE,
    },
  });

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

  const subjectSpecs = [
    { code: 'BCA301', title: 'Database Management Systems', prog: 'BCA', sem: 3, credits: 4 },
    { code: 'BCA302', title: 'Full-Stack Web Engineering', prog: 'BCA', sem: 3, credits: 4 },
    { code: 'BCA303', title: 'Operating Systems Architecture', prog: 'BCA', sem: 3, credits: 4 },
    { code: 'BCA304', title: 'Computer Networks & Security', prog: 'BCA', sem: 3, credits: 3 },
    { code: 'BCA305', title: 'Software Engineering Principles', prog: 'BCA', sem: 3, credits: 3 },
    { code: 'BCA101', title: 'Programming Fundamentals in C', prog: 'BCA', sem: 1, credits: 4 },
    { code: 'BCA102', title: 'Discrete Mathematics', prog: 'BCA', sem: 1, credits: 4 },
    { code: 'BCA103', title: 'Digital Logic & Computer Org', prog: 'BCA', sem: 1, credits: 3 },
    { code: 'BCA104', title: 'Technical Communication', prog: 'BCA', sem: 1, credits: 2 },
    { code: 'MCA101', title: 'Advanced Algorithms & Complexity', prog: 'MCA', sem: 1, credits: 4 },
    { code: 'MCA102', title: 'Distributed Cloud Systems', prog: 'MCA', sem: 1, credits: 4 },
    { code: 'MCA103', title: 'Enterprise Data Warehousing', prog: 'MCA', sem: 1, credits: 4 },
    { code: 'BBA101', title: 'Principles of Management', prog: 'BBA', sem: 1, credits: 4 },
    { code: 'BBA301', title: 'Corporate Finance & Valuation', prog: 'BBA', sem: 3, credits: 4 },
    { code: 'BBA302', title: 'Operations & Supply Chain', prog: 'BBA', sem: 3, credits: 3 },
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

  const roleRows = await client.role.findMany();
  const roleIdByCode = Object.fromEntries(roleRows.map((r) => [r.code, r.id]));
  const sharedHash = hashPassword(TEST_FIXTURE_PASSWORD);

  async function ensureUser(username: string, email: string, fullName: string, roleCode: string, phone: string) {
    const existing = await client.user.findUnique({ where: { email } });
    if (existing) return existing;
    return client.user.create({
      data: {
        username: deriveUsername(username),
        email,
        fullName,
        phone,
        passwordHash: sharedHash,
        status: UserStatus.ACTIVE,
        roles: { create: { roleId: roleIdByCode[roleCode]! } },
      },
    });
  }

  const adminUser = await ensureUser('admin.fixture', 'admin@fixture.test', 'Test Administrator', ROLES.ADMIN, '+91-98100-00001');
  const examCellUser = await ensureUser('examcell.fixture', 'examcell@fixture.test', 'Dr. Rajeshwari Menon', ROLES.EXAM_CELL, '+91-98100-00002');

  const facultySpecs = [
    { username: 'faculty.fixture', email: 'faculty@fixture.test', name: 'Dr. Meera Sharma', code: 'FAC-101', dept: deptCs.id, desig: 'Professor & HoD', spec: 'Database Systems', room: 'CS-201' },
    { username: 'faculty2.fixture', email: 'faculty2@fixture.test', name: 'Prof. Arjun Deshmukh', code: 'FAC-102', dept: deptCs.id, desig: 'Associate Professor', spec: 'Web Systems', room: 'CS-204' },
    { username: 'faculty3.fixture', email: 'faculty3@fixture.test', name: 'Dr. Nidhi Kulkarni', code: 'FAC-103', dept: deptCs.id, desig: 'Assistant Professor', spec: 'Operating Systems', room: 'CS-208' },
    { username: 'faculty4.fixture', email: 'faculty4@fixture.test', name: 'Prof. Rohan Banerjee', code: 'FAC-104', dept: deptCs.id, desig: 'Assistant Professor', spec: 'Network Security', room: 'CS-212' },
    { username: 'faculty5.fixture', email: 'faculty5@fixture.test', name: 'Dr. Ananya Sen', code: 'FAC-105', dept: deptCs.id, desig: 'Associate Professor', spec: 'Algorithms', room: 'CS-215' },
    { username: 'faculty6.fixture', email: 'faculty6@fixture.test', name: 'Prof. Vikram Malhotra', code: 'FAC-201', dept: deptMgmt.id, desig: 'Professor & HoD', spec: 'Corporate Strategy', room: 'MG-101' },
    { username: 'faculty7.fixture', email: 'faculty7@fixture.test', name: 'Dr. Priya Nair', code: 'FAC-202', dept: deptMgmt.id, desig: 'Associate Professor', spec: 'Corporate Finance', room: 'MG-105' },
    { username: 'faculty8.fixture', email: 'faculty8@fixture.test', name: 'Prof. Siddharth Joshi', code: 'FAC-203', dept: deptMgmt.id, desig: 'Assistant Professor', spec: 'Operations Research', room: 'MG-109' },
    { username: 'faculty9.fixture', email: 'faculty9@fixture.test', name: 'Dr. Kavita Iyer', code: 'FAC-301', dept: deptComm.id, desig: 'Professor & HoD', spec: 'Financial Accounting', room: 'CM-301' },
    { username: 'faculty10.fixture', email: 'faculty10@fixture.test', name: 'Prof. Devendra Rao', code: 'FAC-302', dept: deptComm.id, desig: 'Assistant Professor', spec: 'Taxation & Law', room: 'CM-304' },
  ];

  const facultyRecords: Array<{ id: number; userId: number; dept: number; code: string }> = [];
  for (let i = 0; i < facultySpecs.length; i++) {
    const f = facultySpecs[i]!;
    const u = await ensureUser(f.username, f.email, f.name, ROLES.FACULTY, `+91-98200-${String(i + 1).padStart(5, '0')}`);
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
          where: { academicSessionId: currentSession.id, sectionId: secId, subjectId: sub.id },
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

  const firstNames = ['Aarav', 'Isha', 'Vivaan', 'Ananya', 'Aditya', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Sanya', 'Ishaan', 'Kritika'];
  const lastNames = ['Singh', 'Verma', 'Patel', 'Sharma', 'Nair', 'Kulkarni', 'Gupta', 'Reddy', 'Mehta', 'Kapoor'];

  const cohortDistribution = [
    { prog: 'BCA', sem: 3, count: 14 },
    { prog: 'BCA', sem: 1, count: 6 },
    { prog: 'MCA', sem: 1, count: 4 },
    { prog: 'BBA', sem: 3, count: 4 },
    { prog: 'BCOM', sem: 3, count: 4 },
  ];

  const seededStudents: Array<{ id: number; userId: number; prog: string; sem: number; sectionId: number; idx: number }> = [];
  let globalIdx = 0;

  for (const cohort of cohortDistribution) {
    const pInfo = programs[cohort.prog]!;
    const semId = semestersByProg[cohort.prog]![cohort.sem]!;
    const secIds = sectionsByProgSem[`${cohort.prog}-${cohort.sem}`]!;

    for (let j = 0; j < cohort.count; j++) {
      globalIdx++;
      const username = globalIdx === 1 ? 'student.fixture' : `student${globalIdx}.fixture`;
      const email = globalIdx === 1 ? 'student@fixture.test' : `student${globalIdx}@fixture.test`;
      const fullName =
        globalIdx === 1
          ? 'Aarav Singh'
          : globalIdx === 2
            ? 'Isha Verma'
            : `${firstNames[globalIdx % firstNames.length]} ${lastNames[(globalIdx * 3) % lastNames.length]}`;
      const enrollmentNumber = `CS-2026-${String(globalIdx).padStart(4, '0')}`;
      const sectionId = secIds[j % secIds.length]!;

      const u = await ensureUser(username, email, fullName, ROLES.STUDENT, `+91-97100-${String(globalIdx).padStart(5, '0')}`);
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
          guardianName: `Guardian of ${fullName}`,
          address: `${10 + globalIdx} University Avenue`,
          academicStatus: AcademicStatus.ACTIVE,
        },
      });
      seededStudents.push({ id: student.id, userId: u.id, prog: cohort.prog, sem: cohort.sem, sectionId, idx: globalIdx });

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

  const pastExam = await client.examSession.create({
    data: {
      academicSessionId: pastSession.id,
      title: 'Even Semester Examination 2025-26',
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
      isDemo: true,
      issuedById: examCellUser.id,
    },
  });

  await client.examApplication.create({
    data: {
      examSessionId: openExam.id,
      studentId: thirdStudent.id,
      declarationNote: 'Requesting consideration despite absence.',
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

  await client.notice.createMany({
    data: [
      {
        title: 'End Semester Examination Dec 2026 Registration Open',
        body: 'Eligible students with at least 75% recorded attendance may submit their examination application forms.',
        targetAudience: NoticeAudience.STUDENT,
        authorId: examCellUser.id,
        status: NoticeStatus.PUBLISHED,
        publishedAt: new Date(),
      },
      {
        title: 'Faculty Attendance Locking Policy Reminder',
        body: 'Class attendance records must be submitted within the session week.',
        targetAudience: NoticeAudience.FACULTY,
        authorId: adminUser.id,
        status: NoticeStatus.PUBLISHED,
        publishedAt: new Date(),
      },
    ],
  });

  // Unused import guard reference
  void PERMISSIONS;
}
