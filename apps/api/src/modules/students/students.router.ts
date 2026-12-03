import { AcademicStatus, DayOfWeek, Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { isoDateSchema, PERMISSIONS, ROLES } from '@campussync/shared';
import { prisma } from '../../config/prisma.js';
import { authenticate, hasPermission, hasRole, requireCsrf, requirePermission } from '../../middleware/auth.js';
import { recordAudit } from '../../utils/audit.js';
import { Errors } from '../../utils/errors.js';
import { asyncHandler, parseBody, parseIntId } from '../../utils/http.js';
import { paginatedResult, parsePagination } from '../../utils/pagination.js';
import { hashPassword } from '../../utils/password.js';

export const studentsRouter = Router();
studentsRouter.use(authenticate, requireCsrf);

const DAY_INDEX_TO_ENUM: Record<number, DayOfWeek | null> = {
  0: null,
  1: DayOfWeek.MON,
  2: DayOfWeek.TUE,
  3: DayOfWeek.WED,
  4: DayOfWeek.THU,
  5: DayOfWeek.FRI,
  6: DayOfWeek.SAT,
};

// Student Portal: Overview
studentsRouter.get(
  '/me/overview',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    if (!auth.studentId) {
      throw Errors.forbidden('Student profile is not linked to this account.');
    }

    const student = await prisma.student.findUniqueOrThrow({
      where: { id: auth.studentId },
      include: {
        user: { select: { fullName: true, email: true, phone: true } },
        department: true,
        program: true,
        currentSemester: true,
        section: { include: { academicSession: true } },
      },
    });

    const thresholdConfig = await prisma.systemConfig.findUnique({
      where: { key: 'attendance_eligibility_threshold' },
    });
    const threshold = Number(thresholdConfig?.value ?? 75);

    const enrollments = await prisma.enrollment.findMany({
      where: { studentId: student.id, status: 'ACTIVE' },
      include: { subject: true },
    });

    const attendanceRecords = await prisma.attendanceRecord.findMany({
      where: { studentId: student.id },
      include: { classSession: { select: { subjectId: true } } },
    });

    const courseAttendance = enrollments.map((e) => {
      const subRecs = attendanceRecords.filter((r) => r.classSession.subjectId === e.subjectId);
      const present = subRecs.filter((r) => r.status === 'PRESENT').length;
      const total = subRecs.length;
      const percentage = total > 0 ? Number(((present / total) * 100).toFixed(1)) : null;
      return {
        subjectId: e.subjectId,
        code: e.subject.code,
        title: e.subject.title,
        credits: e.subject.credits,
        present,
        total,
        percentage,
        belowThreshold: percentage !== null && percentage < threshold,
      };
    });

    const totalPresent = attendanceRecords.filter((r) => r.status === 'PRESENT').length;
    const totalRecorded = attendanceRecords.length;
    const overallAttendancePct =
      totalRecorded > 0 ? Number(((totalPresent / totalRecorded) * 100).toFixed(1)) : null;

    const todayEnum = DAY_INDEX_TO_ENUM[new Date().getDay()];
    const todaysClasses = todayEnum
      ? await prisma.timetableEntry.findMany({
          where: { sectionId: student.sectionId, dayOfWeek: todayEnum, status: 'ACTIVE' },
          include: {
            subject: { select: { code: true, title: true } },
            faculty: { include: { user: { select: { fullName: true } } } },
          },
          orderBy: { startTime: 'asc' },
        })
      : [];

    const [upcomingSchedules, applications, publishedResultsCount, notices] = await Promise.all([
      prisma.examSchedule.findMany({
        where: {
          status: 'PUBLISHED',
          subjectId: { in: enrollments.map((e) => e.subjectId) },
          examDate: { gte: new Date(new Date().toISOString().slice(0, 10)) },
        },
        include: { subject: { select: { code: true, title: true } }, examSession: { select: { title: true } } },
        orderBy: { examDate: 'asc' },
        take: 5,
      }),
      prisma.examApplication.findMany({
        where: { studentId: student.id },
        include: { examSession: { select: { id: true, title: true, status: true } } },
        orderBy: { submittedAt: 'desc' },
      }),
      prisma.result.count({ where: { studentId: student.id, status: 'PUBLISHED' } }),
      prisma.notice.findMany({
        where: {
          status: 'PUBLISHED',
          targetAudience: { in: ['ALL', 'STUDENT'] },
          OR: [{ departmentId: null }, { departmentId: student.departmentId }],
        },
        orderBy: { id: 'desc' },
        take: 5,
      }),
    ]);

    res.json({
      student,
      attendanceThreshold: threshold,
      overallAttendancePct,
      totalPresent,
      totalRecorded,
      courseAttendance,
      todaysClasses,
      upcomingSchedules,
      applications,
      publishedResultsCount,
      notices,
    });
  }),
);

// Student Portal: Own Profile
studentsRouter.get(
  '/me/profile',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    if (!auth.studentId) throw Errors.forbidden('Student profile not found.');

    const student = await prisma.student.findUniqueOrThrow({
      where: { id: auth.studentId },
      include: {
        user: { select: { id: true, email: true, fullName: true, phone: true, status: true } },
        department: true,
        program: true,
        currentSemester: true,
        section: true,
      },
    });
    res.json({ student });
  }),
);

// Student can edit ONLY personal contact fields; official academic fields remain protected
studentsRouter.patch(
  '/me/profile',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    if (!auth.studentId) throw Errors.forbidden('Student profile not found.');

    const body = parseBody(
      z.object({
        phone: z.string().trim().min(6).max(30).optional(),
        guardianName: z.string().trim().min(2).max(150).optional(),
        address: z.string().trim().min(5).max(255).optional(),
      }),
      req.body,
    );

    const updated = await prisma.$transaction(async (tx) => {
      if (body.phone !== undefined) {
        await tx.user.update({ where: { id: auth.userId }, data: { phone: body.phone } });
      }
      const st = await tx.student.update({
        where: { id: auth.studentId! },
        data: {
          ...(body.guardianName !== undefined ? { guardianName: body.guardianName } : {}),
          ...(body.address !== undefined ? { address: body.address } : {}),
        },
        include: {
          user: { select: { id: true, email: true, fullName: true, phone: true, status: true } },
          department: true,
          program: true,
          currentSemester: true,
          section: true,
        },
      });
      await recordAudit(
        {
          actorId: auth.userId,
          actorRole: auth.roles.join(','),
          action: 'STUDENT_PERSONAL_PROFILE_UPDATED',
          entityType: 'Student',
          entityId: auth.studentId,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return st;
    });

    res.json({ student: updated });
  }),
);

// Admin / Exam Cell: Student Directory
function buildStudentWhere(query: Record<string, unknown>, search: string): Prisma.StudentWhereInput {
  const departmentId = query.departmentId ? Number(query.departmentId) : undefined;
  const programId = query.programId ? Number(query.programId) : undefined;
  const currentSemesterId = query.semesterId ? Number(query.semesterId) : undefined;
  const sectionId = query.sectionId ? Number(query.sectionId) : undefined;
  const academicStatus =
    typeof query.academicStatus === 'string' && query.academicStatus
      ? (query.academicStatus as AcademicStatus)
      : undefined;

  return {
    ...(departmentId ? { departmentId } : {}),
    ...(programId ? { programId } : {}),
    ...(currentSemesterId ? { currentSemesterId } : {}),
    ...(sectionId ? { sectionId } : {}),
    ...(academicStatus ? { academicStatus } : {}),
    ...(search
      ? {
          OR: [
            { enrollmentNumber: { contains: search } },
            { user: { fullName: { contains: search } } },
            { user: { email: { contains: search } } },
          ],
        }
      : {}),
  };
}

studentsRouter.get(
  '/',
  requirePermission(PERMISSIONS.STUDENTS_READ),
  asyncHandler(async (req, res) => {
    const pg = parsePagination(req);
    const where = buildStudentWhere(req.query as Record<string, unknown>, pg.search);

    const [total, items] = await Promise.all([
      prisma.student.count({ where }),
      prisma.student.findMany({
        where,
        skip: pg.skip,
        take: pg.take,
        orderBy: { enrollmentNumber: 'asc' },
        include: {
          user: { select: { id: true, email: true, fullName: true, phone: true, status: true } },
          department: { select: { id: true, code: true, name: true } },
          program: { select: { id: true, code: true, name: true } },
          currentSemester: { select: { id: true, number: true, name: true } },
          section: { select: { id: true, name: true } },
        },
      }),
    ]);

    res.json(paginatedResult(items, total, pg));
  }),
);

// CSV Export
studentsRouter.get(
  '/export',
  requirePermission(PERMISSIONS.STUDENTS_READ),
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const where = buildStudentWhere(req.query as Record<string, unknown>, search);
    const students = await prisma.student.findMany({
      where,
      orderBy: { enrollmentNumber: 'asc' },
      include: {
        user: { select: { fullName: true, email: true, phone: true, status: true } },
        department: { select: { code: true } },
        program: { select: { code: true } },
        currentSemester: { select: { number: true } },
        section: { select: { name: true } },
      },
    });

    const escapeCsv = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const header = ['EnrollmentNumber', 'FullName', 'Email', 'Phone', 'Department', 'Program', 'BatchYear', 'Semester', 'Section', 'AcademicStatus', 'AccountStatus'];
    const rows = students.map((s) =>
      [
        s.enrollmentNumber,
        s.user.fullName,
        s.user.email,
        s.user.phone ?? '',
        s.department.code,
        s.program.code,
        s.batchYear,
        s.currentSemester.number,
        s.section.name,
        s.academicStatus,
        s.user.status,
      ]
        .map(escapeCsv)
        .join(','),
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="campussync-students.csv"');
    res.send([header.join(','), ...rows].join('\n'));
  }),
);

// CSV Import Preview & Commit
const csvRowSchema = z.object({
  enrollmentNumber: z.string().trim().min(3).max(40),
  fullName: z.string().trim().min(2).max(150),
  email: z.string().trim().email(),
  programCode: z.string().trim().min(2).max(24),
  semesterNumber: z.coerce.number().int().min(1).max(12),
  sectionName: z.string().trim().min(1).max(40),
  batchYear: z.coerce.number().int().min(2015).max(2040),
  phone: z.string().trim().max(30).optional(),
  password: z.string().min(12).max(128).optional(),
});

async function validateImportRows(rawRows: unknown[]) {
  const [programs, currentSession, existingEmails, existingEnrollments] = await Promise.all([
    prisma.program.findMany({ include: { semesters: true, sections: true } }),
    prisma.academicSession.findFirst({ where: { isCurrent: true } }),
    prisma.user.findMany({ select: { email: true } }),
    prisma.student.findMany({ select: { enrollmentNumber: true } }),
  ]);

  const emailSet = new Set(existingEmails.map((e) => e.email.toLowerCase()));
  const enrollSet = new Set(existingEnrollments.map((e) => e.enrollmentNumber.toUpperCase()));
  const seenEmails = new Set<string>();
  const seenEnrollments = new Set<string>();

  const validRows: Array<{
    rowNumber: number;
    enrollmentNumber: string;
    fullName: string;
    email: string;
    departmentId: number;
    programId: number;
    semesterId: number;
    sectionId: number;
    batchYear: number;
    phone?: string;
    password: string;
  }> = [];
  const errors: Array<{ rowNumber: number; message: string }> = [];

  for (let i = 0; i < rawRows.length; i++) {
    const rowNumber = i + 1;
    const parsed = csvRowSchema.safeParse(rawRows[i]);
    if (!parsed.success) {
      errors.push({
        rowNumber,
        message: parsed.error.issues.map((iss) => `${iss.path.join('.')}: ${iss.message}`).join('; '),
      });
      continue;
    }

    const r = parsed.data;
    const emailLower = r.email.toLowerCase();
    const enrollUpper = r.enrollmentNumber.toUpperCase();

    if (emailSet.has(emailLower) || seenEmails.has(emailLower)) {
      errors.push({ rowNumber, message: `Duplicate or existing email: ${emailLower}` });
      continue;
    }
    if (enrollSet.has(enrollUpper) || seenEnrollments.has(enrollUpper)) {
      errors.push({ rowNumber, message: `Duplicate or existing enrollment number: ${enrollUpper}` });
      continue;
    }

    const prog = programs.find((p) => p.code.toUpperCase() === r.programCode.toUpperCase());
    if (!prog) {
      errors.push({ rowNumber, message: `Unknown program code: ${r.programCode}` });
      continue;
    }
    const sem = prog.semesters.find((s) => s.number === r.semesterNumber);
    if (!sem) {
      errors.push({ rowNumber, message: `Semester ${r.semesterNumber} not configured for ${prog.code}` });
      continue;
    }
    const sec = prog.sections.find(
      (s) =>
        s.semesterId === sem.id &&
        s.name.toLowerCase() === r.sectionName.toLowerCase() &&
        (!currentSession || s.academicSessionId === currentSession.id),
    );
    if (!sec) {
      errors.push({ rowNumber, message: `Section "${r.sectionName}" not found for ${prog.code} Sem ${r.semesterNumber}` });
      continue;
    }

    seenEmails.add(emailLower);
    seenEnrollments.add(enrollUpper);
    validRows.push({
      rowNumber,
      enrollmentNumber: enrollUpper,
      fullName: r.fullName,
      email: emailLower,
      departmentId: prog.departmentId,
      programId: prog.id,
      semesterId: sem.id,
      sectionId: sec.id,
      batchYear: r.batchYear,
      phone: r.phone,
      password: r.password ?? 'CampusTemp123!',
    });
  }

  return { validRows, errors };
}

studentsRouter.post(
  '/import/preview',
  requirePermission(PERMISSIONS.STUDENTS_WRITE),
  asyncHandler(async (req, res) => {
    const body = parseBody(z.object({ rows: z.array(z.record(z.unknown())).min(1).max(200) }), req.body);
    const result = await validateImportRows(body.rows);
    res.json({
      totalRows: body.rows.length,
      validCount: result.validRows.length,
      errorCount: result.errors.length,
      errors: result.errors,
      preview: result.validRows.map(({ password: _pw, ...rest }) => rest),
    });
  }),
);

studentsRouter.post(
  '/import/commit',
  requirePermission(PERMISSIONS.STUDENTS_WRITE),
  asyncHandler(async (req, res) => {
    const body = parseBody(z.object({ rows: z.array(z.record(z.unknown())).min(1).max(200) }), req.body);
    const result = await validateImportRows(body.rows);
    if (result.errors.length > 0) {
      throw Errors.badRequest('CSV import rejected because one or more rows have validation errors.', result.errors);
    }

    const studentRole = await prisma.role.findUniqueOrThrow({ where: { code: ROLES.STUDENT } });
    const currentSession = await prisma.academicSession.findFirst({ where: { isCurrent: true } });

    const createdIds = await prisma.$transaction(async (tx) => {
      const ids: number[] = [];
      for (const row of result.validRows) {
        const user = await tx.user.create({
          data: {
            email: row.email,
            fullName: row.fullName,
            phone: row.phone ?? null,
            passwordHash: hashPassword(row.password),
            mustChangePassword: true,
            roles: { create: { roleId: studentRole.id } },
          },
        });
        const student = await tx.student.create({
          data: {
            userId: user.id,
            enrollmentNumber: row.enrollmentNumber,
            departmentId: row.departmentId,
            programId: row.programId,
            batchYear: row.batchYear,
            currentSemesterId: row.semesterId,
            sectionId: row.sectionId,
          },
        });
        if (currentSession) {
          const subjects = await tx.subject.findMany({
            where: { programId: row.programId, semesterId: row.semesterId, status: 'ACTIVE' },
          });
          if (subjects.length > 0) {
            await tx.enrollment.createMany({
              data: subjects.map((s) => ({
                studentId: student.id,
                subjectId: s.id,
                academicSessionId: currentSession.id,
                sectionId: row.sectionId,
              })),
            });
          }
        }
        ids.push(student.id);
      }
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'STUDENTS_CSV_IMPORTED',
          entityType: 'Student',
          details: { count: ids.length },
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return ids;
    });

    res.status(201).json({ importedCount: createdIds.length });
  }),
);

// Single student detail (Admin/ExamCell OR strictly own student record)
studentsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const id = parseIntId(req.params.id, 'student ID');

    const canReadAll = hasPermission(auth, PERMISSIONS.STUDENTS_READ);
    if (!canReadAll && (!hasRole(auth, ROLES.STUDENT) || auth.studentId !== id)) {
      throw Errors.forbidden('Access denied to another student record.');
    }

    const student = await prisma.student.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, email: true, fullName: true, phone: true, status: true, lastLoginAt: true } },
        department: true,
        program: true,
        currentSemester: true,
        section: true,
        enrollments: {
          include: {
            subject: true,
            academicSession: true,
            section: true,
          },
        },
      },
    });

    if (!student) throw Errors.notFound('Student not found');
    res.json({ student });
  }),
);

const createStudentSchema = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().min(2).max(150),
  phone: z.string().trim().max(30).optional(),
  password: z.string().min(12).max(128),
  enrollmentNumber: z.string().trim().min(3).max(40),
  departmentId: z.number().int().positive(),
  programId: z.number().int().positive(),
  batchYear: z.number().int().min(2015).max(2040),
  currentSemesterId: z.number().int().positive(),
  sectionId: z.number().int().positive(),
  guardianName: z.string().trim().max(150).optional(),
  address: z.string().trim().max(255).optional(),
  dateOfBirth: isoDateSchema.optional(),
  autoEnrollSemesterSubjects: z.boolean().default(true),
});

studentsRouter.post(
  '/',
  requirePermission(PERMISSIONS.STUDENTS_WRITE),
  asyncHandler(async (req, res) => {
    const body = parseBody(createStudentSchema, req.body);
    const studentRole = await prisma.role.findUniqueOrThrow({ where: { code: ROLES.STUDENT } });
    const currentSession = await prisma.academicSession.findFirst({ where: { isCurrent: true } });

    const student = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: body.email.toLowerCase(),
          fullName: body.fullName,
          phone: body.phone ?? null,
          passwordHash: hashPassword(body.password),
          mustChangePassword: true,
          roles: { create: { roleId: studentRole.id } },
        },
      });
      const created = await tx.student.create({
        data: {
          userId: user.id,
          enrollmentNumber: body.enrollmentNumber.toUpperCase(),
          departmentId: body.departmentId,
          programId: body.programId,
          batchYear: body.batchYear,
          currentSemesterId: body.currentSemesterId,
          sectionId: body.sectionId,
          guardianName: body.guardianName ?? null,
          address: body.address ?? null,
          dateOfBirth: body.dateOfBirth ? new Date(body.dateOfBirth) : null,
        },
        include: { user: { select: { id: true, email: true, fullName: true } } },
      });
      if (body.autoEnrollSemesterSubjects && currentSession) {
        const subs = await tx.subject.findMany({
          where: { programId: body.programId, semesterId: body.currentSemesterId, status: 'ACTIVE' },
        });
        if (subs.length > 0) {
          await tx.enrollment.createMany({
            data: subs.map((s) => ({
              studentId: created.id,
              subjectId: s.id,
              academicSessionId: currentSession.id,
              sectionId: body.sectionId,
            })),
          });
        }
      }
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'STUDENT_CREATED',
          entityType: 'Student',
          entityId: created.id,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return created;
    });

    res.status(201).json({ student });
  }),
);

studentsRouter.patch(
  '/:id',
  requirePermission(PERMISSIONS.STUDENTS_WRITE),
  asyncHandler(async (req, res) => {
    const id = parseIntId(req.params.id, 'student ID');
    const body = parseBody(
      z.object({
        fullName: z.string().trim().min(2).max(150).optional(),
        phone: z.string().trim().max(30).nullable().optional(),
        currentSemesterId: z.number().int().positive().optional(),
        sectionId: z.number().int().positive().optional(),
        academicStatus: z.nativeEnum(AcademicStatus).optional(),
        guardianName: z.string().trim().max(150).nullable().optional(),
        address: z.string().trim().max(255).nullable().optional(),
      }),
      req.body,
    );

    const existing = await prisma.student.findUnique({ where: { id } });
    if (!existing) throw Errors.notFound('Student not found');

    const student = await prisma.$transaction(async (tx) => {
      if (body.fullName !== undefined || body.phone !== undefined) {
        await tx.user.update({
          where: { id: existing.userId },
          data: {
            ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
            ...(body.phone !== undefined ? { phone: body.phone } : {}),
          },
        });
      }
      const updated = await tx.student.update({
        where: { id },
        data: {
          ...(body.currentSemesterId !== undefined ? { currentSemesterId: body.currentSemesterId } : {}),
          ...(body.sectionId !== undefined ? { sectionId: body.sectionId } : {}),
          ...(body.academicStatus !== undefined ? { academicStatus: body.academicStatus } : {}),
          ...(body.guardianName !== undefined ? { guardianName: body.guardianName } : {}),
          ...(body.address !== undefined ? { address: body.address } : {}),
        },
      });
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'STUDENT_UPDATED',
          entityType: 'Student',
          entityId: id,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return updated;
    });

    res.json({ student });
  }),
);
