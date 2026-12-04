import { DayOfWeek, Prisma, RecordStatus } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { isoDateSchema, PERMISSIONS, timeStringSchema } from '@campussync/shared';
import { prisma } from '../../config/prisma.js';
import { requirePermission } from '../../middleware/auth.js';
import { recordAudit } from '../../utils/audit.js';
import { Errors } from '../../utils/errors.js';
import { asyncHandler, parseBody, parseIntId } from '../../utils/http.js';
import { withSerializableTransaction } from '../../utils/tx.js';

export const academicRouter = Router();

// Academic Sessions
academicRouter.get(
  '/sessions',
  asyncHandler(async (_req, res) => {
    const items = await prisma.academicSession.findMany({ orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }] });
    res.json({ items });
  }),
);

const sessionSchema = z.object({
  code: z.string().trim().min(2).max(32),
  name: z.string().trim().min(3).max(120),
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  isCurrent: z.boolean().default(false),
});

academicRouter.post(
  '/sessions',
  requirePermission(PERMISSIONS.ACADEMIC_MANAGE),
  asyncHandler(async (req, res) => {
    const body = parseBody(sessionSchema, req.body);
    if (body.startDate > body.endDate) throw Errors.badRequest('Start date must precede end date.');

    const item = await prisma.$transaction(async (tx) => {
      if (body.isCurrent) {
        await tx.academicSession.updateMany({ where: { isCurrent: true }, data: { isCurrent: false } });
      }
      const created = await tx.academicSession.create({
        data: {
          code: body.code,
          name: body.name,
          startDate: new Date(body.startDate),
          endDate: new Date(body.endDate),
          isCurrent: body.isCurrent,
        },
      });
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'ACADEMIC_SESSION_CREATED',
          entityType: 'AcademicSession',
          entityId: created.id,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return created;
    });
    res.status(201).json({ item });
  }),
);

academicRouter.patch(
  '/sessions/:id',
  requirePermission(PERMISSIONS.ACADEMIC_MANAGE),
  asyncHandler(async (req, res) => {
    const id = parseIntId(req.params.id, 'session ID');
    const body = parseBody(
      z.object({
        name: z.string().trim().min(3).max(120).optional(),
        isCurrent: z.boolean().optional(),
        status: z.nativeEnum(RecordStatus).optional(),
      }),
      req.body,
    );

    const item = await prisma.$transaction(async (tx) => {
      if (body.isCurrent) {
        await tx.academicSession.updateMany({ where: { isCurrent: true }, data: { isCurrent: false } });
      }
      const updated = await tx.academicSession.update({
        where: { id },
        data: {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.isCurrent !== undefined ? { isCurrent: body.isCurrent } : {}),
          ...(body.status !== undefined ? { status: body.status } : {}),
        },
      });
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'ACADEMIC_SESSION_UPDATED',
          entityType: 'AcademicSession',
          entityId: id,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return updated;
    });
    res.json({ item });
  }),
);

// Departments
academicRouter.get(
  '/departments',
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const items = await prisma.department.findMany({
      where: search
        ? { OR: [{ code: { contains: search } }, { name: { contains: search } }] }
        : undefined,
      include: { _count: { select: { programs: true, subjects: true, students: true, faculty: true } } },
      orderBy: { code: 'asc' },
    });
    res.json({ items });
  }),
);

const departmentSchema = z.object({
  code: z.string().trim().min(2).max(24).toUpperCase(),
  name: z.string().trim().min(3).max(150),
  headName: z.string().trim().max(150).optional(),
});

academicRouter.post(
  '/departments',
  requirePermission(PERMISSIONS.ACADEMIC_MANAGE),
  asyncHandler(async (req, res) => {
    const body = parseBody(departmentSchema, req.body);
    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.department.create({
        data: { code: body.code, name: body.name, headName: body.headName ?? null },
      });
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'DEPARTMENT_CREATED',
          entityType: 'Department',
          entityId: created.id,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return created;
    });
    res.status(201).json({ item });
  }),
);

academicRouter.patch(
  '/departments/:id',
  requirePermission(PERMISSIONS.ACADEMIC_MANAGE),
  asyncHandler(async (req, res) => {
    const id = parseIntId(req.params.id, 'department ID');
    const body = parseBody(
      z.object({
        name: z.string().trim().min(3).max(150).optional(),
        headName: z.string().trim().max(150).nullable().optional(),
        status: z.nativeEnum(RecordStatus).optional(),
      }),
      req.body,
    );
    const item = await prisma.department.update({ where: { id }, data: body });
    res.json({ item });
  }),
);

// Programs
academicRouter.get(
  '/programs',
  asyncHandler(async (req, res) => {
    const departmentId = req.query.departmentId ? Number(req.query.departmentId) : undefined;
    const items = await prisma.program.findMany({
      where: departmentId ? { departmentId } : undefined,
      include: {
        department: { select: { id: true, code: true, name: true } },
        semesters: { orderBy: { number: 'asc' } },
        _count: { select: { students: true, subjects: true } },
      },
      orderBy: { code: 'asc' },
    });
    res.json({ items });
  }),
);

const programSchema = z.object({
  departmentId: z.number().int().positive(),
  code: z.string().trim().min(2).max(24).toUpperCase(),
  name: z.string().trim().min(3).max(150),
  degreeType: z.enum(['UG', 'PG', 'DIPLOMA']).default('UG'),
  totalSemesters: z.number().int().min(1).max(12).default(6),
});

academicRouter.post(
  '/programs',
  requirePermission(PERMISSIONS.ACADEMIC_MANAGE),
  asyncHandler(async (req, res) => {
    const body = parseBody(programSchema, req.body);
    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.program.create({ data: body });
      for (let i = 1; i <= body.totalSemesters; i++) {
        await tx.semester.create({
          data: { programId: created.id, number: i, name: `Semester ${i}` },
        });
      }
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'PROGRAM_CREATED',
          entityType: 'Program',
          entityId: created.id,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return created;
    });
    res.status(201).json({ item });
  }),
);

// Semesters & Sections
academicRouter.get(
  '/semesters',
  asyncHandler(async (req, res) => {
    const programId = req.query.programId ? Number(req.query.programId) : undefined;
    const items = await prisma.semester.findMany({
      where: programId ? { programId } : undefined,
      include: { program: { select: { id: true, code: true, name: true } } },
      orderBy: [{ programId: 'asc' }, { number: 'asc' }],
    });
    res.json({ items });
  }),
);

academicRouter.get(
  '/sections',
  asyncHandler(async (req, res) => {
    const programId = req.query.programId ? Number(req.query.programId) : undefined;
    const semesterId = req.query.semesterId ? Number(req.query.semesterId) : undefined;
    const academicSessionId = req.query.academicSessionId ? Number(req.query.academicSessionId) : undefined;
    const items = await prisma.section.findMany({
      where: {
        ...(programId ? { programId } : {}),
        ...(semesterId ? { semesterId } : {}),
        ...(academicSessionId ? { academicSessionId } : {}),
      },
      include: {
        program: { select: { id: true, code: true, name: true } },
        semester: { select: { id: true, number: true, name: true } },
        academicSession: { select: { id: true, code: true, name: true } },
        _count: { select: { students: true } },
      },
      orderBy: [{ programId: 'asc' }, { semesterId: 'asc' }, { name: 'asc' }],
    });
    res.json({ items });
  }),
);

academicRouter.post(
  '/sections',
  requirePermission(PERMISSIONS.ACADEMIC_MANAGE),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        programId: z.number().int().positive(),
        semesterId: z.number().int().positive(),
        academicSessionId: z.number().int().positive(),
        name: z.string().trim().min(1).max(40),
        capacity: z.number().int().min(1).max(300).default(60),
      }),
      req.body,
    );
    const sem = await prisma.semester.findUnique({ where: { id: body.semesterId } });
    if (!sem || sem.programId !== body.programId) {
      throw Errors.badRequest('Selected semester does not belong to the chosen program.');
    }
    const item = await prisma.section.create({ data: body });
    res.status(201).json({ item });
  }),
);

// Subjects
academicRouter.get(
  '/subjects',
  asyncHandler(async (req, res) => {
    const programId = req.query.programId ? Number(req.query.programId) : undefined;
    const semesterId = req.query.semesterId ? Number(req.query.semesterId) : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const items = await prisma.subject.findMany({
      where: {
        ...(programId ? { programId } : {}),
        ...(semesterId ? { semesterId } : {}),
        ...(search ? { OR: [{ code: { contains: search } }, { title: { contains: search } }] } : {}),
      },
      include: {
        department: { select: { id: true, code: true, name: true } },
        program: { select: { id: true, code: true, name: true } },
        semester: { select: { id: true, number: true, name: true } },
      },
      orderBy: { code: 'asc' },
    });
    res.json({ items });
  }),
);

academicRouter.post(
  '/subjects',
  requirePermission(PERMISSIONS.ACADEMIC_MANAGE),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        departmentId: z.number().int().positive(),
        programId: z.number().int().positive(),
        semesterId: z.number().int().positive(),
        code: z.string().trim().min(2).max(32).toUpperCase(),
        title: z.string().trim().min(3).max(180),
        credits: z.number().int().min(1).max(12).default(4),
        maxMarks: z.number().int().min(10).max(500).default(100),
        passingMarks: z.number().int().min(1).max(500).default(40),
      }),
      req.body,
    );
    if (body.passingMarks > body.maxMarks) {
      throw Errors.badRequest('Passing marks cannot exceed maximum marks.');
    }
    const item = await prisma.subject.create({ data: body });
    res.status(201).json({ item });
  }),
);

academicRouter.patch(
  '/subjects/:id',
  requirePermission(PERMISSIONS.ACADEMIC_MANAGE),
  asyncHandler(async (req, res) => {
    const id = parseIntId(req.params.id, 'subject ID');
    const body = parseBody(
      z.object({
        title: z.string().trim().min(3).max(180).optional(),
        credits: z.number().int().min(1).max(12).optional(),
        status: z.nativeEnum(RecordStatus).optional(),
      }),
      req.body,
    );
    const item = await prisma.subject.update({ where: { id }, data: body });
    res.json({ item });
  }),
);

// Faculty Assignments
academicRouter.get(
  '/faculty-assignments',
  asyncHandler(async (req, res) => {
    const facultyId = req.query.facultyId ? Number(req.query.facultyId) : undefined;
    const academicSessionId = req.query.academicSessionId ? Number(req.query.academicSessionId) : undefined;
    const items = await prisma.facultyAssignment.findMany({
      where: {
        ...(facultyId ? { facultyId } : {}),
        ...(academicSessionId ? { academicSessionId } : {}),
      },
      include: {
        faculty: { include: { user: { select: { fullName: true, email: true } } } },
        subject: { select: { id: true, code: true, title: true } },
        section: { select: { id: true, name: true, program: { select: { code: true } }, semester: { select: { number: true } } } },
        academicSession: { select: { id: true, code: true } },
      },
      orderBy: { id: 'desc' },
    });
    res.json({ items });
  }),
);

academicRouter.post(
  '/faculty-assignments',
  requirePermission(PERMISSIONS.FACULTY_MANAGE),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        facultyId: z.number().int().positive(),
        subjectId: z.number().int().positive(),
        academicSessionId: z.number().int().positive(),
        sectionId: z.number().int().positive(),
      }),
      req.body,
    );

    const [faculty, subject, section, session] = await Promise.all([
      prisma.faculty.findUnique({ where: { id: body.facultyId } }),
      prisma.subject.findUnique({ where: { id: body.subjectId } }),
      prisma.section.findUnique({ where: { id: body.sectionId } }),
      prisma.academicSession.findUnique({ where: { id: body.academicSessionId } }),
    ]);
    if (!faculty || !subject || !section || !session) {
      throw Errors.badRequest('Faculty, subject, section, or academic session not found.');
    }
    if (section.academicSessionId !== body.academicSessionId) {
      throw Errors.badRequest('Selected section does not belong to the chosen academic session.');
    }
    if (subject.programId !== section.programId || subject.semesterId !== section.semesterId) {
      throw Errors.badRequest('Subject program and semester must match the selected section.');
    }

    const item = await prisma.facultyAssignment.create({ data: body });
    res.status(201).json({ item });
  }),
);

// Enrollments
academicRouter.get(
  '/enrollments',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const subjectId = req.query.subjectId ? Number(req.query.subjectId) : undefined;
    const sectionId = req.query.sectionId ? Number(req.query.sectionId) : undefined;
    const studentIdQuery = req.query.studentId ? Number(req.query.studentId) : undefined;

    let studentFilter = studentIdQuery;
    if (auth.roles.includes('STUDENT') && !auth.roles.includes('ADMIN')) {
      studentFilter = auth.studentId ?? -1;
    }

    const items = await prisma.enrollment.findMany({
      where: {
        ...(studentFilter ? { studentId: studentFilter } : {}),
        ...(subjectId ? { subjectId } : {}),
        ...(sectionId ? { sectionId } : {}),
      },
      include: {
        student: { include: { user: { select: { fullName: true, email: true } } } },
        subject: { include: { semester: { select: { number: true, name: true } }, program: { select: { code: true } } } },
        section: { select: { id: true, name: true } },
        academicSession: { select: { id: true, code: true, name: true } },
      },
      orderBy: { id: 'desc' },
      take: 200,
    });
    res.json({ items });
  }),
);

academicRouter.post(
  '/enrollments',
  requirePermission(PERMISSIONS.STUDENTS_WRITE),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        studentId: z.number().int().positive(),
        subjectId: z.number().int().positive(),
        academicSessionId: z.number().int().positive(),
        sectionId: z.number().int().positive(),
      }),
      req.body,
    );

    const [student, subject, section, session] = await Promise.all([
      prisma.student.findUnique({ where: { id: body.studentId } }),
      prisma.subject.findUnique({ where: { id: body.subjectId } }),
      prisma.section.findUnique({ where: { id: body.sectionId } }),
      prisma.academicSession.findUnique({ where: { id: body.academicSessionId } }),
    ]);

    if (!student || !subject || !section || !session) {
      throw Errors.badRequest('Student, subject, section, or academic session not found.');
    }
    if (student.academicStatus !== 'ACTIVE') {
      throw Errors.badRequest('Only active students can be enrolled in subjects.');
    }
    if (section.academicSessionId !== body.academicSessionId) {
      throw Errors.badRequest('Section does not belong to the selected academic session.');
    }
    if (subject.programId !== student.programId) {
      throw Errors.badRequest('Subject belongs to a different academic program than the student.');
    }
    if (section.programId !== student.programId) {
      throw Errors.badRequest('Section belongs to a different academic program than the student.');
    }

    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.enrollment.create({ data: body });
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'ENROLLMENT_CREATED',
          entityType: 'Enrollment',
          entityId: created.id,
          details: body,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return created;
    });

    res.status(201).json({ item });
  }),
);

// Timetables with conflict detection
function timesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart < bEnd && bStart < aEnd;
}

academicRouter.get(
  '/timetables',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const sectionId = req.query.sectionId ? Number(req.query.sectionId) : undefined;
    const facultyIdQuery = req.query.facultyId ? Number(req.query.facultyId) : undefined;

    let where: Prisma.TimetableEntryWhereInput = { status: RecordStatus.ACTIVE };

    if (auth.roles.includes('STUDENT') && auth.studentId && !auth.roles.includes('ADMIN')) {
      const st = await prisma.student.findUnique({ where: { id: auth.studentId }, select: { sectionId: true } });
      where = { ...where, sectionId: st?.sectionId ?? -1 };
    } else if (auth.roles.includes('FACULTY') && auth.facultyId && !auth.roles.includes('ADMIN')) {
      where = { ...where, facultyId: auth.facultyId };
    } else {
      where = {
        ...where,
        ...(sectionId ? { sectionId } : {}),
        ...(facultyIdQuery ? { facultyId: facultyIdQuery } : {}),
      };
    }

    const items = await prisma.timetableEntry.findMany({
      where,
      include: {
        subject: { select: { id: true, code: true, title: true, credits: true } },
        section: {
          select: { id: true, name: true, program: { select: { code: true } }, semester: { select: { number: true } } },
        },
        faculty: { include: { user: { select: { fullName: true } } } },
        academicSession: { select: { id: true, code: true } },
      },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    });
    res.json({ items });
  }),
);

academicRouter.post(
  '/timetables',
  requirePermission(PERMISSIONS.TIMETABLE_MANAGE),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        academicSessionId: z.number().int().positive(),
        sectionId: z.number().int().positive(),
        subjectId: z.number().int().positive(),
        facultyId: z.number().int().positive(),
        dayOfWeek: z.nativeEnum(DayOfWeek),
        startTime: timeStringSchema,
        endTime: timeStringSchema,
        room: z.string().trim().min(2).max(60),
      }),
      req.body,
    );

    if (body.startTime >= body.endTime) {
      throw Errors.badRequest('Class end time must be after start time.');
    }

    const item = await withSerializableTransaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM academic_sessions WHERE id = ${body.academicSessionId} FOR UPDATE`;
      const existingSameDay = await tx.timetableEntry.findMany({
        where: {
          academicSessionId: body.academicSessionId,
          dayOfWeek: body.dayOfWeek,
          status: RecordStatus.ACTIVE,
        },
      });

      for (const slot of existingSameDay) {
        if (!timesOverlap(body.startTime, body.endTime, slot.startTime, slot.endTime)) continue;
        if (slot.sectionId === body.sectionId) {
          throw Errors.conflict(`Section already has a class scheduled from ${slot.startTime} to ${slot.endTime}.`);
        }
        if (slot.facultyId === body.facultyId) {
          throw Errors.conflict(`Faculty member is already teaching another class from ${slot.startTime} to ${slot.endTime}.`);
        }
        if (slot.room.toLowerCase() === body.room.toLowerCase()) {
          throw Errors.conflict(`Room ${body.room} is occupied from ${slot.startTime} to ${slot.endTime}.`);
        }
      }

      const created = await tx.timetableEntry.create({ data: body });
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'TIMETABLE_ENTRY_CREATED',
          entityType: 'TimetableEntry',
          entityId: created.id,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return created;
    });

    res.status(201).json({ item });
  }),
);

academicRouter.delete(
  '/timetables/:id',
  requirePermission(PERMISSIONS.TIMETABLE_MANAGE),
  asyncHandler(async (req, res) => {
    const id = parseIntId(req.params.id, 'timetable entry ID');
    await prisma.timetableEntry.update({ where: { id }, data: { status: RecordStatus.ARCHIVED } });
    res.json({ ok: true });
  }),
);

// Settings & Grading Rules
academicRouter.get(
  '/settings',
  requirePermission(PERMISSIONS.SETTINGS_MANAGE, PERMISSIONS.EXAMS_CONFIGURE),
  asyncHandler(async (_req, res) => {
    const [configs, gradingRules] = await Promise.all([
      prisma.systemConfig.findMany({ orderBy: { key: 'asc' } }),
      prisma.gradingRule.findMany({ orderBy: { minPercentage: 'desc' } }),
    ]);
    res.json({ configs, gradingRules });
  }),
);

academicRouter.patch(
  '/settings',
  requirePermission(PERMISSIONS.SETTINGS_MANAGE),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        updates: z.array(z.object({ key: z.string().min(1), value: z.string().min(1).max(500) })).min(1),
      }),
      req.body,
    );

    await prisma.$transaction(async (tx) => {
      for (const u of body.updates) {
        await tx.systemConfig.upsert({
          where: { key: u.key },
          update: { value: u.value, updatedById: req.auth!.userId },
          create: { key: u.key, value: u.value, updatedById: req.auth!.userId },
        });
      }
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'SYSTEM_CONFIG_UPDATED',
          entityType: 'SystemConfig',
          details: { keys: body.updates.map((u) => u.key) },
          ipAddress: req.ip ?? null,
        },
        tx,
      );
    });

    res.json({ ok: true });
  }),
);

academicRouter.put(
  '/grading-rules',
  requirePermission(PERMISSIONS.SETTINGS_MANAGE),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        rules: z
          .array(
            z.object({
              name: z.string().trim().min(2).max(80),
              minPercentage: z.number().min(0).max(100),
              maxPercentage: z.number().min(0).max(100),
              gradeLetter: z.string().trim().min(1).max(8),
              gradePoint: z.number().min(0).max(10),
              isPassing: z.boolean(),
            }),
          )
          .min(2),
      }),
      req.body,
    );

    await prisma.$transaction(async (tx) => {
      await tx.gradingRule.deleteMany({ where: { academicSessionId: null } });
      await tx.gradingRule.createMany({ data: body.rules });
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'GRADING_RULES_UPDATED',
          entityType: 'GradingRule',
          ipAddress: req.ip ?? null,
        },
        tx,
      );
    });

    res.json({ ok: true });
  }),
);

// Admin operational summary (real DB counts only)
academicRouter.get(
  '/admin-summary',
  requirePermission(PERMISSIONS.ACADEMIC_MANAGE, PERMISSIONS.STUDENTS_READ, PERMISSIONS.EXAMS_CONFIGURE),
  asyncHandler(async (_req, res) => {
    const [
      activeStudents,
      activeFaculty,
      activeDepartments,
      activePrograms,
      activeSessions,
      activeSections,
      activeSubjects,
      pendingExamApps,
      openExams,
      unpublishedResults,
      recentAudit,
      currentSession,
    ] = await Promise.all([
      prisma.student.count({ where: { academicStatus: 'ACTIVE' } }),
      prisma.faculty.count({ where: { status: 'ACTIVE' } }),
      prisma.department.count({ where: { status: 'ACTIVE' } }),
      prisma.program.count(),
      prisma.academicSession.count({ where: { status: 'ACTIVE' } }),
      prisma.section.count(),
      prisma.subject.count({ where: { status: 'ACTIVE' } }),
      prisma.examApplication.count({ where: { status: 'SUBMITTED' } }),
      prisma.examSession.count({ where: { status: 'OPEN' } }),
      prisma.result.count({ where: { status: { in: ['DRAFT', 'VERIFIED'] } } }),
      prisma.auditLog.findMany({
        take: 8,
        orderBy: { id: 'desc' },
        include: { actor: { select: { fullName: true, email: true } } },
      }),
      prisma.academicSession.findFirst({ where: { isCurrent: true } }),
    ]);

    res.json({
      currentSession,
      counts: {
        activeStudents,
        activeFaculty,
        activeDepartments,
        activePrograms,
        activeSessions,
        activeSections,
        activeSubjects,
        pendingExamApps,
        openExams,
        unpublishedResults,
      },
      recentAudit,
    });
  }),
);
