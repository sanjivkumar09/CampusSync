import { AttendanceStatus, ClassSessionStatus, Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { isoDateSchema, PERMISSIONS, ROLES, timeStringSchema } from '@campussync/shared';
import { prisma } from '../../config/prisma.js';
import { authenticate, hasPermission, hasRole, requireCsrf } from '../../middleware/auth.js';
import { recordAudit } from '../../utils/audit.js';
import { Errors } from '../../utils/errors.js';
import { asyncHandler, parseBody } from '../../utils/http.js';

export const attendanceRouter = Router();
attendanceRouter.use(authenticate, requireCsrf);

// List conducted class sessions with counts (scoped by role)
attendanceRouter.get(
  '/sessions',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const subjectId = req.query.subjectId ? Number(req.query.subjectId) : undefined;
    const sectionId = req.query.sectionId ? Number(req.query.sectionId) : undefined;
    const fromDate = typeof req.query.from === 'string' && req.query.from ? new Date(req.query.from) : undefined;
    const toDate = typeof req.query.to === 'string' && req.query.to ? new Date(req.query.to) : undefined;

    const where: Prisma.ClassSessionWhereInput = {
      ...(subjectId ? { subjectId } : {}),
      ...(sectionId ? { sectionId } : {}),
      ...(fromDate || toDate
        ? {
            sessionDate: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
    };

    if (hasRole(auth, ROLES.FACULTY) && !hasRole(auth, ROLES.ADMIN)) {
      where.facultyId = auth.facultyId ?? -1;
    } else if (hasRole(auth, ROLES.STUDENT) && !hasRole(auth, ROLES.ADMIN)) {
      const enrollments = await prisma.enrollment.findMany({
        where: { studentId: auth.studentId ?? -1, status: 'ACTIVE' },
        select: { subjectId: true, sectionId: true },
      });
      where.OR = enrollments.length
        ? enrollments.map((e) => ({ subjectId: e.subjectId, sectionId: e.sectionId }))
        : [{ id: -1 }];
    }

    const sessions = await prisma.classSession.findMany({
      where,
      include: {
        subject: { select: { id: true, code: true, title: true } },
        section: { select: { id: true, name: true, program: { select: { code: true } } } },
        faculty: { include: { user: { select: { fullName: true } } } },
        attendanceRecords: {
          include: {
            student: { include: { user: { select: { fullName: true } } } },
          },
          orderBy: { student: { enrollmentNumber: 'asc' } },
        },
      },
      orderBy: [{ sessionDate: 'desc' }, { startTime: 'desc' }],
      take: 100,
    });

    res.json({ items: sessions });
  }),
);

// Batch classroom attendance submission (transactional, validates faculty assignment & enrolled roster)
const batchAttendanceSchema = z.object({
  academicSessionId: z.number().int().positive(),
  subjectId: z.number().int().positive(),
  sectionId: z.number().int().positive(),
  sessionDate: isoDateSchema,
  startTime: timeStringSchema.default('09:00'),
  endTime: timeStringSchema.default('10:00'),
  topic: z.string().trim().max(200).optional(),
  correctionReason: z.string().trim().max(255).optional(),
  records: z
    .array(
      z.object({
        studentId: z.number().int().positive(),
        status: z.nativeEnum(AttendanceStatus),
      }),
    )
    .min(1, 'At least one student attendance entry is required'),
});

attendanceRouter.post(
  '/batch',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const canAdminCorrect = hasPermission(auth, PERMISSIONS.ATTENDANCE_CORRECT) && hasRole(auth, ROLES.ADMIN);
    const canMark = hasPermission(auth, PERMISSIONS.ATTENDANCE_MARK);

    if (!canMark && !canAdminCorrect) {
      throw Errors.forbidden('You do not have permission to record attendance.');
    }

    const body = parseBody(batchAttendanceSchema, req.body);
    if (body.startTime >= body.endTime) {
      throw Errors.badRequest('Class end time must be after start time.');
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    if (body.sessionDate > todayStr) {
      throw Errors.badRequest('Cannot record attendance for a future date.');
    }

    // Check duplicate student IDs in payload
    const payloadStudentIds = body.records.map((r) => r.studentId);
    if (new Set(payloadStudentIds).size !== payloadStudentIds.length) {
      throw Errors.badRequest('Duplicate student entries found in attendance submission.');
    }

    // Verify faculty assignment (unless Admin)
    let facultyId: number;
    if (hasRole(auth, ROLES.ADMIN)) {
      const assignment = await prisma.facultyAssignment.findFirst({
        where: {
          subjectId: body.subjectId,
          sectionId: body.sectionId,
          academicSessionId: body.academicSessionId,
          status: 'ACTIVE',
        },
      });
      if (!assignment) {
        throw Errors.badRequest('No active faculty assignment exists for this subject and section.');
      }
      facultyId = assignment.facultyId;
    } else {
      if (!auth.facultyId) throw Errors.forbidden('Faculty profile not found.');
      const assignment = await prisma.facultyAssignment.findFirst({
        where: {
          facultyId: auth.facultyId,
          subjectId: body.subjectId,
          sectionId: body.sectionId,
          academicSessionId: body.academicSessionId,
          status: 'ACTIVE',
        },
      });
      if (!assignment) {
        throw Errors.forbidden('You are not assigned to teach this subject and section.');
      }
      facultyId = auth.facultyId;
    }

    // Verify correction window for existing class sessions (non-admin)
    const sessionDateObj = new Date(body.sessionDate);
    const existingSession = await prisma.classSession.findUnique({
      where: {
        subjectId_sectionId_sessionDate_startTime: {
          subjectId: body.subjectId,
          sectionId: body.sectionId,
          sessionDate: sessionDateObj,
          startTime: body.startTime,
        },
      },
    });

    if (existingSession && !hasRole(auth, ROLES.ADMIN)) {
      const windowCfg = await prisma.systemConfig.findUnique({
        where: { key: 'attendance_correction_window_days' },
      });
      const maxDays = Number(windowCfg?.value ?? 7);
      const ageDays = Math.floor((Date.now() - sessionDateObj.getTime()) / (1000 * 60 * 60 * 24));
      if (ageDays > maxDays) {
        throw Errors.forbidden(
          `Attendance corrections older than ${maxDays} days require Academic Administration approval.`,
        );
      }
      if (!body.correctionReason?.trim()) {
        throw Errors.badRequest('Provide a correction reason when updating a previously recorded session.');
      }
    }

    // Validate all students are actively enrolled in this subject + section + academicSession
    const activeEnrollments = await prisma.enrollment.findMany({
      where: {
        subjectId: body.subjectId,
        sectionId: body.sectionId,
        academicSessionId: body.academicSessionId,
        status: 'ACTIVE',
      },
      select: { studentId: true },
    });
    const enrolledSet = new Set(activeEnrollments.map((e) => e.studentId));
    for (const r of body.records) {
      if (!enrolledSet.has(r.studentId)) {
        throw Errors.badRequest(`Student ID ${r.studentId} is not actively enrolled in this class.`);
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const cs = await tx.classSession.upsert({
        where: {
          subjectId_sectionId_sessionDate_startTime: {
            subjectId: body.subjectId,
            sectionId: body.sectionId,
            sessionDate: sessionDateObj,
            startTime: body.startTime,
          },
        },
        update: {
          topic: body.topic ?? existingSession?.topic ?? null,
          status: ClassSessionStatus.COMPLETED,
        },
        create: {
          academicSessionId: body.academicSessionId,
          subjectId: body.subjectId,
          sectionId: body.sectionId,
          facultyId,
          sessionDate: sessionDateObj,
          startTime: body.startTime,
          endTime: body.endTime,
          topic: body.topic ?? null,
          status: ClassSessionStatus.COMPLETED,
          createdById: auth.userId,
        },
      });

      for (const entry of body.records) {
        await tx.attendanceRecord.upsert({
          where: { classSessionId_studentId: { classSessionId: cs.id, studentId: entry.studentId } },
          update: {
            status: entry.status,
            updatedById: auth.userId,
            correctionReason: body.correctionReason ?? null,
          },
          create: {
            classSessionId: cs.id,
            studentId: entry.studentId,
            status: entry.status,
            markedById: auth.userId,
          },
        });
      }

      const presentCount = body.records.filter((r) => r.status === 'PRESENT').length;
      const absentCount = body.records.length - presentCount;

      await recordAudit(
        {
          actorId: auth.userId,
          actorRole: auth.roles.join(','),
          action: existingSession ? 'ATTENDANCE_SESSION_CORRECTED' : 'ATTENDANCE_SESSION_RECORDED',
          entityType: 'ClassSession',
          entityId: cs.id,
          details: {
            subjectId: body.subjectId,
            sectionId: body.sectionId,
            sessionDate: body.sessionDate,
            presentCount,
            absentCount,
            correctionReason: body.correctionReason ?? null,
          },
          ipAddress: req.ip ?? null,
        },
        tx,
      );

      return { classSessionId: cs.id, presentCount, absentCount, totalCount: body.records.length };
    });

    res.status(201).json(result);
  }),
);

// Student attendance summary & date-wise log (strictly isolated to own studentId unless admin)
attendanceRouter.get(
  '/student-summary',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const requestedStudentId = req.query.studentId ? Number(req.query.studentId) : auth.studentId;
    if (!requestedStudentId) {
      throw Errors.badRequest('Student ID is required.');
    }

    const isAdmin = hasRole(auth, ROLES.ADMIN) || hasRole(auth, ROLES.EXAM_CELL);
    if (!isAdmin && auth.studentId !== requestedStudentId) {
      throw Errors.forbidden('You can only view your own attendance records.');
    }

    const subjectIdFilter = req.query.subjectId ? Number(req.query.subjectId) : undefined;
    const fromDate = typeof req.query.from === 'string' && req.query.from ? new Date(req.query.from) : undefined;
    const toDate = typeof req.query.to === 'string' && req.query.to ? new Date(req.query.to) : undefined;

    const [thresholdCfg, enrollments, records] = await Promise.all([
      prisma.systemConfig.findUnique({ where: { key: 'attendance_eligibility_threshold' } }),
      prisma.enrollment.findMany({
        where: { studentId: requestedStudentId, status: 'ACTIVE' },
        include: { subject: true },
      }),
      prisma.attendanceRecord.findMany({
        where: {
          studentId: requestedStudentId,
          classSession: {
            status: 'COMPLETED',
            ...(subjectIdFilter ? { subjectId: subjectIdFilter } : {}),
            ...(fromDate || toDate
              ? {
                  sessionDate: {
                    ...(fromDate ? { gte: fromDate } : {}),
                    ...(toDate ? { lte: toDate } : {}),
                  },
                }
              : {}),
          },
        },
        include: {
          classSession: {
            include: {
              subject: { select: { id: true, code: true, title: true } },
              faculty: { include: { user: { select: { fullName: true } } } },
            },
          },
        },
        orderBy: { classSession: { sessionDate: 'desc' } },
      }),
    ]);

    const threshold = Number(thresholdCfg?.value ?? 75);

    // Subject summary uses all completed records for the student (unfiltered by subject/date)
    const allStudentRecords =
      subjectIdFilter || fromDate || toDate
        ? await prisma.attendanceRecord.findMany({
            where: { studentId: requestedStudentId, classSession: { status: 'COMPLETED' } },
            include: { classSession: { select: { subjectId: true } } },
          })
        : records;

    const bySubject = enrollments.map((e) => {
      const subRecs = allStudentRecords.filter((r) => r.classSession.subjectId === e.subjectId);
      const present = subRecs.filter((r) => r.status === 'PRESENT').length;
      const total = subRecs.length;
      const absent = total - present;
      const percentage = total > 0 ? Number(((present / total) * 100).toFixed(1)) : null;
      return {
        subjectId: e.subjectId,
        code: e.subject.code,
        title: e.subject.title,
        present,
        absent,
        total,
        percentage,
        eligible: percentage === null ? true : percentage >= threshold,
      };
    });

    const totalPresent = allStudentRecords.filter((r) => r.status === 'PRESENT').length;
    const totalConducted = allStudentRecords.length;
    const overallPercentage =
      totalConducted > 0 ? Number(((totalPresent / totalConducted) * 100).toFixed(1)) : null;

    res.json({
      threshold,
      overall: {
        present: totalPresent,
        absent: totalConducted - totalPresent,
        conducted: totalConducted,
        percentage: overallPercentage,
        eligible: overallPercentage === null ? true : overallPercentage >= threshold,
      },
      bySubject,
      records,
    });
  }),
);
