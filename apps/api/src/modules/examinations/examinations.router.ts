import { ExamApplicationStatus, ExamSessionStatus, ExamType, PublishStatus } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { getKolkataDateString, isoDateSchema, PERMISSIONS, ROLES, timeStringSchema } from '@campussync/shared';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { hasPermission, hasRole, requirePermission } from '../../middleware/auth.js';
import { recordAudit } from '../../utils/audit.js';
import { Errors } from '../../utils/errors.js';
import { asyncHandler, parseBody, parseIntId } from '../../utils/http.js';
import { buildPdfBuffer, drawDemoFooter, drawInstitutionalHeader, drawMetadataBox } from '../../utils/pdf.js';
import { withSerializableTransaction } from '../../utils/tx.js';

export const examinationsRouter = Router();

function timesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart < bEnd && bStart < aEnd;
}

async function computeStudentAttendancePct(studentId: number): Promise<number> {
  const records = await prisma.attendanceRecord.findMany({
    where: { studentId, classSession: { status: 'COMPLETED' } },
    select: { status: true },
  });
  if (records.length === 0) return 100;
  const present = records.filter((r) => r.status === 'PRESENT').length;
  return Number(((present / records.length) * 100).toFixed(2));
}

// List examination sessions (students only see sessions covering their program & semester)
examinationsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    if (hasRole(auth, ROLES.STUDENT) && !hasRole(auth, ROLES.ADMIN) && !hasRole(auth, ROLES.EXAM_CELL)) {
      if (!auth.studentId) throw Errors.forbidden('Student profile missing.');
      const student = await prisma.student.findUniqueOrThrow({ where: { id: auth.studentId } });
      const sessions = await prisma.examSession.findMany({
        where: {
          status: { in: [ExamSessionStatus.OPEN, ExamSessionStatus.CLOSED, ExamSessionStatus.COMPLETED] },
          examSubjects: {
            some: { programId: student.programId, semesterId: student.currentSemesterId },
          },
        },
        include: {
          academicSession: { select: { code: true, name: true } },
          examSubjects: {
            where: { programId: student.programId, semesterId: student.currentSemesterId },
            include: { subject: { select: { id: true, code: true, title: true, credits: true } } },
          },
        },
        orderBy: { id: 'desc' },
      });
      res.json({ items: sessions });
      return;
    }

    const sessions = await prisma.examSession.findMany({
      include: {
        academicSession: { select: { id: true, code: true, name: true } },
        examSubjects: {
          include: {
            program: { select: { id: true, code: true } },
            semester: { select: { id: true, number: true } },
            subject: { select: { id: true, code: true, title: true } },
          },
        },
        _count: { select: { applications: true, schedules: true, results: true } },
      },
      orderBy: { id: 'desc' },
    });
    res.json({ items: sessions });
  }),
);

// Create examination session
examinationsRouter.post(
  '/',
  requirePermission(PERMISSIONS.EXAMS_CONFIGURE),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        academicSessionId: z.number().int().positive(),
        title: z.string().trim().min(3).max(180),
        examType: z.nativeEnum(ExamType).default(ExamType.REGULAR),
        registrationOpensAt: isoDateSchema,
        registrationClosesAt: isoDateSchema,
        minAttendancePercent: z.number().min(0).max(100).default(75),
        status: z.nativeEnum(ExamSessionStatus).default(ExamSessionStatus.OPEN),
        subjectIds: z.array(z.number().int().positive()).optional(),
      }),
      req.body,
    );

    if (body.registrationOpensAt > body.registrationClosesAt) {
      throw Errors.badRequest('Registration open date must precede closing date.');
    }

    const created = await prisma.$transaction(async (tx) => {
      const exam = await tx.examSession.create({
        data: {
          academicSessionId: body.academicSessionId,
          title: body.title,
          examType: body.examType,
          registrationOpensAt: new Date(body.registrationOpensAt),
          registrationClosesAt: new Date(body.registrationClosesAt),
          minAttendancePercent: body.minAttendancePercent,
          status: body.status,
        },
      });

      if (body.subjectIds && body.subjectIds.length > 0) {
        const subs = await tx.subject.findMany({ where: { id: { in: body.subjectIds } } });
        if (subs.length > 0) {
          await tx.examSubject.createMany({
            data: subs.map((s) => ({
              examSessionId: exam.id,
              programId: s.programId,
              semesterId: s.semesterId,
              subjectId: s.id,
              maxMarks: s.maxMarks,
              passingMarks: s.passingMarks,
            })),
          });
        }
      }

      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'EXAM_SESSION_CREATED',
          entityType: 'ExamSession',
          entityId: exam.id,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return exam;
    });

    res.status(201).json({ item: created });
  }),
);

// Map subjects to an examination session
examinationsRouter.post(
  '/:id/subjects',
  requirePermission(PERMISSIONS.EXAMS_CONFIGURE),
  asyncHandler(async (req, res) => {
    const examSessionId = parseIntId(req.params.id, 'exam session ID');
    const body = parseBody(
      z.object({
        subjectIds: z.array(z.number().int().positive()).min(1),
      }),
      req.body,
    );

    const subs = await prisma.subject.findMany({ where: { id: { in: body.subjectIds } } });
    if (subs.length !== body.subjectIds.length) {
      throw Errors.badRequest('One or more subjects not found.');
    }

    for (const s of subs) {
      await prisma.examSubject.upsert({
        where: { examSessionId_subjectId: { examSessionId, subjectId: s.id } },
        update: {},
        create: {
          examSessionId,
          programId: s.programId,
          semesterId: s.semesterId,
          subjectId: s.id,
          maxMarks: s.maxMarks,
          passingMarks: s.passingMarks,
        },
      });
    }

    res.status(201).json({ ok: true, count: subs.length });
  }),
);

// Applications: List (student sees own; exam cell/admin sees all with filters)
examinationsRouter.get(
  '/applications',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const examSessionId = req.query.examSessionId ? Number(req.query.examSessionId) : undefined;
    const status =
      typeof req.query.status === 'string' && req.query.status
        ? (req.query.status as ExamApplicationStatus)
        : undefined;

    if (hasRole(auth, ROLES.STUDENT) && !hasPermission(auth, PERMISSIONS.EXAMS_REVIEW)) {
      const items = await prisma.examApplication.findMany({
        where: {
          studentId: auth.studentId ?? -1,
          ...(examSessionId ? { examSessionId } : {}),
        },
        include: {
          examSession: true,
          admitCard: { select: { id: true, serialNumber: true, issuedAt: true } },
        },
        orderBy: { submittedAt: 'desc' },
      });
      res.json({ items });
      return;
    }

    if (!hasPermission(auth, PERMISSIONS.EXAMS_REVIEW) && !hasPermission(auth, PERMISSIONS.EXAMS_CONFIGURE)) {
      throw Errors.forbidden();
    }

    const items = await prisma.examApplication.findMany({
      where: {
        ...(examSessionId ? { examSessionId } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        examSession: { select: { id: true, title: true, minAttendancePercent: true } },
        student: {
          include: {
            user: { select: { fullName: true, email: true } },
            program: { select: { code: true } },
            currentSemester: { select: { number: true } },
          },
        },
        admitCard: { select: { id: true, serialNumber: true } },
      },
      orderBy: { submittedAt: 'desc' },
    });
    res.json({ items });
  }),
);

// Student submits examination application
examinationsRouter.post(
  '/applications',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    if (!auth.studentId) throw Errors.forbidden('Only enrolled students can submit exam applications.');

    const body = parseBody(
      z.object({
        examSessionId: z.number().int().positive(),
        declarationNote: z.string().trim().min(5, 'Enter your examination declaration').max(500),
      }),
      req.body,
    );

    const [student, exam] = await Promise.all([
      prisma.student.findUniqueOrThrow({
        where: { id: auth.studentId },
        include: {
          enrollments: { where: { status: 'ACTIVE' } },
        },
      }),
      prisma.examSession.findUnique({
        where: { id: body.examSessionId },
        include: { examSubjects: true },
      }),
    ]);

    if (!exam) throw Errors.notFound('Examination session not found.');
    if (student.academicStatus !== 'ACTIVE') {
      throw Errors.forbidden('Only active students may register for examinations.');
    }
    if (student.enrollments.length === 0) {
      throw Errors.badRequest('No active course enrollments found for your account.');
    }

    const applicableSubjects = exam.examSubjects.filter(
      (es) => es.programId === student.programId && es.semesterId === student.currentSemesterId,
    );
    if (applicableSubjects.length === 0) {
      throw Errors.badRequest('This examination session does not cover your current program and semester.');
    }

    const today = getKolkataDateString();
    const opens = exam.registrationOpensAt.toISOString().slice(0, 10);
    const closes = exam.registrationClosesAt.toISOString().slice(0, 10);

    if (exam.status !== ExamSessionStatus.OPEN || today < opens || today > closes) {
      throw Errors.badRequest('Examination registration window is currently closed.');
    }

    const existing = await prisma.examApplication.findUnique({
      where: { examSessionId_studentId: { examSessionId: exam.id, studentId: student.id } },
    });
    if (existing) {
      throw Errors.conflict('You have already submitted an application for this examination session.');
    }

    const attendancePct = await computeStudentAttendancePct(student.id);
    const minRequired = Number(exam.minAttendancePercent);
    const eligibilityMet = attendancePct >= minRequired;
    if (!eligibilityMet) {
      throw Errors.badRequest(
        `Attendance (${attendancePct}%) is below the required ${minRequired}% minimum threshold for this examination.`,
      );
    }

    const app = await prisma.$transaction(async (tx) => {
      const created = await tx.examApplication.create({
        data: {
          examSessionId: exam.id,
          studentId: student.id,
          declarationNote: body.declarationNote,
          attendanceSnapshotPct: attendancePct,
          eligibilityMet,
          status: ExamApplicationStatus.SUBMITTED,
        },
      });
      await recordAudit(
        {
          actorId: auth.userId,
          actorRole: auth.roles.join(','),
          action: 'EXAM_APPLICATION_SUBMITTED',
          entityType: 'ExamApplication',
          entityId: created.id,
          details: { examSessionId: exam.id, attendancePct },
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return created;
    });

    res.status(201).json({ item: app });
  }),
);

// Review exam application (approve / reject)
examinationsRouter.patch(
  '/applications/:id/review',
  requirePermission(PERMISSIONS.EXAMS_REVIEW),
  asyncHandler(async (req, res) => {
    const id = parseIntId(req.params.id, 'application ID');
    const body = parseBody(
      z.object({
        status: z.enum(['APPROVED', 'REJECTED']),
        rejectionReason: z.string().trim().max(300).optional(),
      }),
      req.body,
    );

    if (body.status === 'REJECTED' && !body.rejectionReason?.trim()) {
      throw Errors.badRequest('Provide a clear rejection reason when rejecting an application.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.examApplication.findUnique({ where: { id } });
      if (!existing) throw Errors.notFound('Application not found.');

      const result = await tx.examApplication.updateMany({
        where: { id, status: ExamApplicationStatus.SUBMITTED },
        data: {
          status: body.status,
          rejectionReason: body.status === 'REJECTED' ? body.rejectionReason!.trim() : null,
          reviewedById: req.auth!.userId,
          reviewedAt: new Date(),
        },
      });
      if (result.count !== 1) {
        throw Errors.conflict(`Application has already been ${existing.status.toLowerCase()}.`);
      }

      const app = await tx.examApplication.findUniqueOrThrow({ where: { id } });
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: `EXAM_APPLICATION_${body.status}`,
          entityType: 'ExamApplication',
          entityId: id,
          details: { rejectionReason: body.rejectionReason ?? null },
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return app;
    });

    res.json({ item: updated });
  }),
);

// Examination Schedules (draft hidden from students until published; room + cohort conflict checks)
examinationsRouter.get(
  '/schedules',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const examSessionId = req.query.examSessionId ? Number(req.query.examSessionId) : undefined;
    const isStaff = hasPermission(auth, PERMISSIONS.EXAMS_SCHEDULE) || hasPermission(auth, PERMISSIONS.EXAMS_CONFIGURE);

    if (!isStaff) {
      let subjectFilter: number[] | undefined;
      if (auth.studentId) {
        const enrollments = await prisma.enrollment.findMany({
          where: { studentId: auth.studentId, status: 'ACTIVE' },
          select: { subjectId: true },
        });
        subjectFilter = enrollments.map((e) => e.subjectId);
      }
      const items = await prisma.examSchedule.findMany({
        where: {
          status: PublishStatus.PUBLISHED,
          ...(examSessionId ? { examSessionId } : {}),
          ...(subjectFilter ? { subjectId: { in: subjectFilter.length ? subjectFilter : [-1] } } : {}),
        },
        include: {
          examSession: { select: { id: true, title: true } },
          subject: { include: { program: { select: { code: true } }, semester: { select: { number: true } } } },
        },
        orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }],
      });
      res.json({ items });
      return;
    }

    const items = await prisma.examSchedule.findMany({
      where: examSessionId ? { examSessionId } : undefined,
      include: {
        examSession: { select: { id: true, title: true } },
        subject: { include: { program: { select: { code: true } }, semester: { select: { number: true } } } },
      },
      orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }],
    });
    res.json({ items });
  }),
);

examinationsRouter.post(
  '/schedules',
  requirePermission(PERMISSIONS.EXAMS_SCHEDULE),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        examSessionId: z.number().int().positive(),
        subjectId: z.number().int().positive(),
        examDate: isoDateSchema,
        startTime: timeStringSchema,
        endTime: timeStringSchema,
        room: z.string().trim().min(2).max(80),
      }),
      req.body,
    );

    if (body.startTime >= body.endTime) {
      throw Errors.badRequest('Exam end time must be after start time.');
    }

    const [examSession, subject] = await Promise.all([
      prisma.examSession.findUnique({ where: { id: body.examSessionId } }),
      prisma.subject.findUnique({ where: { id: body.subjectId } }),
    ]);
    if (!examSession) throw Errors.notFound('Examination session not found.');
    if (!subject) throw Errors.notFound('Subject not found.');

    const created = await withSerializableTransaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM exam_sessions WHERE id = ${body.examSessionId} FOR UPDATE`;
      const sameDateSchedules = await tx.examSchedule.findMany({
        where: { examDate: new Date(body.examDate) },
        include: { subject: { select: { programId: true, semesterId: true, code: true } } },
      });

      for (const s of sameDateSchedules) {
        if (!timesOverlap(body.startTime, body.endTime, s.startTime, s.endTime)) continue;
        if (s.room.toLowerCase() === body.room.toLowerCase()) {
          throw Errors.conflict(`Room ${body.room} is already booked on ${body.examDate} (${s.startTime}–${s.endTime}).`);
        }
        if (s.subject.programId === subject.programId && s.subject.semesterId === subject.semesterId) {
          throw Errors.conflict(
            `Cohort conflict: ${s.subject.code} is already scheduled for the same program/semester during ${s.startTime}–${s.endTime}.`,
          );
        }
      }

      const sch = await tx.examSchedule.create({
        data: {
          examSessionId: body.examSessionId,
          subjectId: body.subjectId,
          examDate: new Date(body.examDate),
          startTime: body.startTime,
          endTime: body.endTime,
          room: body.room,
          status: PublishStatus.DRAFT,
        },
      });
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'EXAM_SCHEDULE_CREATED',
          entityType: 'ExamSchedule',
          entityId: sch.id,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return sch;
    });

    res.status(201).json({ item: created });
  }),
);

examinationsRouter.patch(
  '/schedules/:id/publish',
  requirePermission(PERMISSIONS.EXAMS_SCHEDULE),
  asyncHandler(async (req, res) => {
    const id = parseIntId(req.params.id, 'schedule ID');
    const updated = await prisma.$transaction(async (tx) => {
      const sch = await tx.examSchedule.update({
        where: { id },
        data: {
          status: PublishStatus.PUBLISHED,
          publishedById: req.auth!.userId,
          publishedAt: new Date(),
        },
      });
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'EXAM_SCHEDULE_PUBLISHED',
          entityType: 'ExamSchedule',
          entityId: id,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return sch;
    });
    res.json({ item: updated });
  }),
);

// Admit Cards (list, generate, PDF download)
examinationsRouter.get(
  '/admit-cards',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    if (hasRole(auth, ROLES.STUDENT) && !hasPermission(auth, PERMISSIONS.EXAMS_REVIEW)) {
      const items = await prisma.admitCard.findMany({
        where: { studentId: auth.studentId ?? -1 },
        include: {
          examSession: true,
          examApplication: true,
        },
        orderBy: { issuedAt: 'desc' },
      });
      res.json({ items });
      return;
    }

    if (!hasPermission(auth, PERMISSIONS.EXAMS_REVIEW) && !hasPermission(auth, PERMISSIONS.EXAMS_CONFIGURE)) {
      throw Errors.forbidden();
    }

    const items = await prisma.admitCard.findMany({
      include: {
        examSession: { select: { id: true, title: true } },
        student: { include: { user: { select: { fullName: true, email: true } }, program: { select: { code: true } } } },
      },
      orderBy: { issuedAt: 'desc' },
    });
    res.json({ items });
  }),
);

examinationsRouter.post(
  '/admit-cards/issue',
  requirePermission(PERMISSIONS.EXAMS_REVIEW),
  asyncHandler(async (req, res) => {
    const body = parseBody(z.object({ applicationId: z.number().int().positive() }), req.body);

    const app = await prisma.examApplication.findUnique({
      where: { id: body.applicationId },
      include: { student: true, examSession: true },
    });
    if (!app) throw Errors.notFound('Application not found.');
    if (app.status !== ExamApplicationStatus.APPROVED) {
      throw Errors.forbidden('Admit cards can only be issued for approved examination applications.');
    }

    const publishedSchedulesCount = await prisma.examSchedule.count({
      where: {
        examSessionId: app.examSessionId,
        status: PublishStatus.PUBLISHED,
        subject: {
          programId: app.student.programId,
          semesterId: app.student.currentSemesterId,
        },
      },
    });
    if (publishedSchedulesCount === 0) {
      throw Errors.badRequest('Publish at least one examination schedule before issuing admit cards.');
    }

    const existing = await prisma.admitCard.findUnique({
      where: { examApplicationId: app.id },
    });
    if (existing) {
      res.json({ item: existing });
      return;
    }

    const serialNumber = `AC-${app.examSessionId}-${String(app.studentId).padStart(4, '0')}`;
    const card = await prisma.$transaction(async (tx) => {
      const created = await tx.admitCard.create({
        data: {
          examSessionId: app.examSessionId,
          studentId: app.studentId,
          examApplicationId: app.id,
          serialNumber,
          isDemo: env.NODE_ENV === 'test',
          issuedById: req.auth!.userId,
        },
      });
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'ADMIT_CARD_ISSUED',
          entityType: 'AdmitCard',
          entityId: created.id,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return created;
    });

    res.status(201).json({ item: card });
  }),
);

// Download PDF Admit Card (strict student isolation + approval + schedule verification)
examinationsRouter.get(
  '/admit-cards/:id/pdf',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const id = parseIntId(req.params.id, 'admit card ID');

    const card = await prisma.admitCard.findUnique({
      where: { id },
      include: {
        examSession: true,
        examApplication: true,
        student: {
          include: {
            user: { select: { fullName: true, email: true } },
            program: true,
            department: true,
            currentSemester: true,
            section: true,
            enrollments: { where: { status: 'ACTIVE' }, select: { subjectId: true } },
          },
        },
      },
    });

    if (!card) throw Errors.notFound('Admit card not found.');

    const canAdminView = hasPermission(auth, PERMISSIONS.EXAMS_REVIEW);
    if (!canAdminView && card.studentId !== auth.studentId) {
      throw Errors.forbidden('Access denied to another student admit card.');
    }

    if (card.examApplication.status !== ExamApplicationStatus.APPROVED) {
      throw Errors.forbidden('Admit card is locked until examination application is approved.');
    }

    const enrolledIds = card.student.enrollments.map((e) => e.subjectId);
    const schedules = await prisma.examSchedule.findMany({
      where: {
        examSessionId: card.examSessionId,
        status: PublishStatus.PUBLISHED,
        subjectId: { in: enrolledIds.length ? enrolledIds : [-1] },
      },
      include: { subject: { select: { code: true, title: true } } },
      orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }],
    });

    if (schedules.length === 0) {
      throw Errors.forbidden('Examination timetable is not yet published.');
    }

    const instCfg = await prisma.systemConfig.findUnique({ where: { key: 'institution_name' } });
    const instName = instCfg?.value ?? 'CampusSync University';

    const isUnofficialTest = card.isDemo || env.NODE_ENV === 'test';
    const pdf = await buildPdfBuffer((doc) => {
      let y = drawInstitutionalHeader(doc, instName, 'EXAMINATION ADMIT CARD', isUnofficialTest);

      doc.font('Helvetica-Bold').fontSize(12).fillColor('#142538').text(card.examSession.title, 42, y);
      y += 20;

      y = drawMetadataBox(
        doc,
        y,
        [
          ['Candidate', card.student.user.fullName],
          ['Enrollment No', card.student.enrollmentNumber],
          ['Program', `${card.student.program.name} (${card.student.program.code})`],
          ['Department', card.student.department.name],
        ],
        [
          ['Serial No', card.serialNumber],
          ['Issued Date', card.issuedAt.toISOString().slice(0, 10)],
          ['Semester', card.student.currentSemester.name],
          ['Section', card.student.section.name],
        ],
      );

      doc.font('Helvetica-Bold').fontSize(10).fillColor('#142538').text('Scheduled Examination Papers', 42, y);
      y += 16;

      const drawTableHeader = (topY: number) => {
        doc.rect(42, topY, 511, 20).fillAndStroke('#F1F5F9', '#CBD5E1');
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#182230');
        doc.text('CODE', 50, topY + 6, { width: 60 });
        doc.text('SUBJECT TITLE', 115, topY + 6, { width: 195 });
        doc.text('DATE', 318, topY + 6, { width: 70 });
        doc.text('TIME', 392, topY + 6, { width: 75 });
        doc.text('VENUE', 470, topY + 6, { width: 78 });
        return topY + 20;
      };

      y = drawTableHeader(y);

      doc.font('Helvetica').fontSize(8.5);
      schedules.forEach((s, idx) => {
        if (y > 700) {
          doc.addPage();
          y = drawTableHeader(48);
        }
        if (idx % 2 === 1) {
          doc.rect(42, y, 511, 22).fill('#F9FAFB');
        }
        doc.rect(42, y, 511, 22).stroke('#E1E5EB');
        doc.fillColor('#182230');
        doc.font('Helvetica-Bold').text(s.subject.code, 50, y + 7, { width: 60 });
        doc.font('Helvetica').text(s.subject.title, 115, y + 7, { width: 195 });
        doc.text(s.examDate.toISOString().slice(0, 10), 318, y + 7, { width: 70 });
        doc.text(`${s.startTime}–${s.endTime}`, 392, y + 7, { width: 75 });
        doc.text(s.room, 470, y + 7, { width: 78 });
        y += 22;
      });

      y += 18;
      if (y > 670) {
        doc.addPage();
        y = 50;
      }

      doc.rect(42, y, 511, 48).fillAndStroke('#F8FAFC', '#E1E5EB');
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#182230').text('Candidate Instructions', 52, y + 8);
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#475569')
        .text(
          '1. Carry your institutional ID card and this admit card to the examination hall at least 20 minutes prior to commencement.  2. Electronic communication devices are strictly prohibited inside the examination venue.',
          52,
          y + 21,
          { width: 490 },
        );

      const sigY = y + 82;
      doc.moveTo(42, sigY).lineTo(195, sigY).lineWidth(0.75).stroke('#94A3B8');
      doc.font('Helvetica').fontSize(8).fillColor('#475569').text('Candidate Signature', 42, sigY + 5);

      doc.moveTo(380, sigY).lineTo(553, sigY).lineWidth(0.75).stroke('#94A3B8');
      doc.text('Controller of Examinations', 380, sigY + 5, { width: 173, align: 'right' });

      drawDemoFooter(doc, isUnofficialTest);
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="admit-card-${card.serialNumber}.pdf"`);
    res.send(pdf);
  }),
);
