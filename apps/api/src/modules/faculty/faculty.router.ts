import { DayOfWeek, FacultyStatus, Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { PERMISSIONS, ROLES } from '@campussync/shared';
import { prisma } from '../../config/prisma.js';
import { authenticate, requireCsrf, requirePermission } from '../../middleware/auth.js';
import { recordAudit } from '../../utils/audit.js';
import { Errors } from '../../utils/errors.js';
import { asyncHandler, parseBody, parseIntId } from '../../utils/http.js';
import { paginatedResult, parsePagination } from '../../utils/pagination.js';
import { hashPassword } from '../../utils/password.js';

export const facultyRouter = Router();
facultyRouter.use(authenticate, requireCsrf);

const DAY_INDEX_TO_ENUM: Record<number, DayOfWeek | null> = {
  0: null,
  1: DayOfWeek.MON,
  2: DayOfWeek.TUE,
  3: DayOfWeek.WED,
  4: DayOfWeek.THU,
  5: DayOfWeek.FRI,
  6: DayOfWeek.SAT,
};

facultyRouter.get(
  '/me/dashboard',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    if (!auth.facultyId) throw Errors.forbidden('Faculty profile not linked to this account.');

    const faculty = await prisma.faculty.findUniqueOrThrow({
      where: { id: auth.facultyId },
      include: {
        user: { select: { fullName: true, email: true, phone: true } },
        department: true,
      },
    });

    const assignments = await prisma.facultyAssignment.findMany({
      where: { facultyId: faculty.id, status: 'ACTIVE' },
      include: {
        subject: { include: { program: { select: { code: true } }, semester: { select: { number: true } } } },
        section: true,
        academicSession: true,
      },
    });

    const todayEnum = DAY_INDEX_TO_ENUM[new Date().getDay()];
    const todaysSchedule = todayEnum
      ? await prisma.timetableEntry.findMany({
          where: { facultyId: faculty.id, dayOfWeek: todayEnum, status: 'ACTIVE' },
          include: {
            subject: { select: { id: true, code: true, title: true } },
            section: { select: { id: true, name: true, program: { select: { code: true } } } },
          },
          orderBy: { startTime: 'asc' },
        })
      : [];

    const todayStr = new Date().toISOString().slice(0, 10);
    const recordedToday = await prisma.classSession.findMany({
      where: { facultyId: faculty.id, sessionDate: new Date(todayStr) },
      select: { subjectId: true, sectionId: true },
    });
    const recordedSet = new Set(recordedToday.map((s) => `${s.subjectId}-${s.sectionId}`));
    const pendingTodaySessions = todaysSchedule.filter(
      (slot) => !recordedSet.has(`${slot.subjectId}-${slot.sectionId}`),
    );

    const [recentSessions, notices] = await Promise.all([
      prisma.classSession.findMany({
        where: { facultyId: faculty.id },
        include: {
          subject: { select: { code: true, title: true } },
          section: { select: { name: true } },
          _count: { select: { attendanceRecords: true } },
        },
        orderBy: [{ sessionDate: 'desc' }, { id: 'desc' }],
        take: 6,
      }),
      prisma.notice.findMany({
        where: {
          status: 'PUBLISHED',
          OR: [
            { targetAudience: { in: ['ALL', 'FACULTY'] } },
            { authorId: auth.userId },
          ],
        },
        orderBy: { id: 'desc' },
        take: 5,
      }),
    ]);

    res.json({
      faculty,
      assignments,
      todaysSchedule,
      pendingTodaySessions,
      recentSessions,
      notices,
    });
  }),
);

// Faculty assigned classes and enrolled student roster (strictly scoped to assigned subjects/sections)
facultyRouter.get(
  '/me/classes',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    if (!auth.facultyId) throw Errors.forbidden('Faculty profile not found.');

    const assignments = await prisma.facultyAssignment.findMany({
      where: { facultyId: auth.facultyId, status: 'ACTIVE' },
      include: {
        subject: { include: { program: true, semester: true } },
        section: true,
        academicSession: true,
      },
    });

    const enriched = await Promise.all(
      assignments.map(async (a) => {
        const enrollments = await prisma.enrollment.findMany({
          where: {
            subjectId: a.subjectId,
            sectionId: a.sectionId,
            academicSessionId: a.academicSessionId,
            status: 'ACTIVE',
          },
          include: {
            student: {
              include: {
                user: { select: { fullName: true, email: true } },
              },
            },
          },
          orderBy: { student: { enrollmentNumber: 'asc' } },
        });
        return {
          assignmentId: a.id,
          subject: a.subject,
          section: a.section,
          academicSession: a.academicSession,
          students: enrollments.map((e) => ({
            studentId: e.student.id,
            enrollmentNumber: e.student.enrollmentNumber,
            fullName: e.student.user.fullName,
            email: e.student.user.email,
            academicStatus: e.student.academicStatus,
          })),
        };
      }),
    );

    res.json({ classes: enriched });
  }),
);

// Faculty own profile (read + permitted personal contact update)
facultyRouter.get(
  '/me/profile',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    if (!auth.facultyId) throw Errors.forbidden('Faculty profile not found.');

    const faculty = await prisma.faculty.findUniqueOrThrow({
      where: { id: auth.facultyId },
      include: {
        user: { select: { id: true, email: true, fullName: true, phone: true, status: true } },
        department: true,
        assignments: {
          where: { status: 'ACTIVE' },
          include: {
            subject: { select: { code: true, title: true } },
            section: { select: { name: true } },
          },
        },
      },
    });

    res.json({ faculty });
  }),
);

facultyRouter.patch(
  '/me/profile',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    if (!auth.facultyId) throw Errors.forbidden('Faculty profile not found.');

    const body = parseBody(
      z.object({
        phone: z.string().trim().min(6).max(30).optional(),
        specialization: z.string().trim().max(150).optional(),
        officeRoom: z.string().trim().max(50).optional(),
      }),
      req.body,
    );

    const updated = await prisma.$transaction(async (tx) => {
      if (body.phone !== undefined) {
        await tx.user.update({ where: { id: auth.userId }, data: { phone: body.phone } });
      }
      const fac = await tx.faculty.update({
        where: { id: auth.facultyId! },
        data: {
          ...(body.specialization !== undefined ? { specialization: body.specialization } : {}),
          ...(body.officeRoom !== undefined ? { officeRoom: body.officeRoom } : {}),
        },
      });
      await recordAudit(
        {
          actorId: auth.userId,
          actorRole: auth.roles.join(','),
          action: 'FACULTY_PERSONAL_PROFILE_UPDATED',
          entityType: 'Faculty',
          entityId: auth.facultyId,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return fac;
    });

    res.json({ faculty: updated });
  }),
);

// Admin Faculty Directory
facultyRouter.get(
  '/',
  requirePermission(PERMISSIONS.FACULTY_MANAGE, PERMISSIONS.ACADEMIC_MANAGE),
  asyncHandler(async (req, res) => {
    const pg = parsePagination(req);
    const departmentId = req.query.departmentId ? Number(req.query.departmentId) : undefined;
    const where: Prisma.FacultyWhereInput = {
      ...(departmentId ? { departmentId } : {}),
      ...(pg.search
        ? {
            OR: [
              { employeeCode: { contains: pg.search } },
              { user: { fullName: { contains: pg.search } } },
              { user: { email: { contains: pg.search } } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.faculty.count({ where }),
      prisma.faculty.findMany({
        where,
        skip: pg.skip,
        take: pg.take,
        orderBy: { employeeCode: 'asc' },
        include: {
          user: { select: { id: true, email: true, fullName: true, phone: true, status: true } },
          department: { select: { id: true, code: true, name: true } },
          assignments: {
            where: { status: 'ACTIVE' },
            include: {
              subject: { select: { id: true, code: true, title: true } },
              section: { select: { id: true, name: true } },
            },
          },
        },
      }),
    ]);

    res.json(paginatedResult(items, total, pg));
  }),
);

facultyRouter.post(
  '/',
  requirePermission(PERMISSIONS.FACULTY_MANAGE),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        email: z.string().trim().email(),
        fullName: z.string().trim().min(2).max(150),
        phone: z.string().trim().max(30).optional(),
        password: z.string().min(12).max(128),
        employeeCode: z.string().trim().min(2).max(40),
        departmentId: z.number().int().positive(),
        designation: z.string().trim().min(2).max(100),
        specialization: z.string().trim().max(150).optional(),
        officeRoom: z.string().trim().max(50).optional(),
      }),
      req.body,
    );

    const facultyRole = await prisma.role.findUniqueOrThrow({ where: { code: ROLES.FACULTY } });
    const faculty = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: body.email.toLowerCase(),
          fullName: body.fullName,
          phone: body.phone ?? null,
          passwordHash: hashPassword(body.password),
          mustChangePassword: true,
          roles: { create: { roleId: facultyRole.id } },
        },
      });
      const created = await tx.faculty.create({
        data: {
          userId: user.id,
          employeeCode: body.employeeCode.toUpperCase(),
          departmentId: body.departmentId,
          designation: body.designation,
          specialization: body.specialization ?? null,
          officeRoom: body.officeRoom ?? null,
        },
        include: { user: { select: { id: true, email: true, fullName: true } } },
      });
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'FACULTY_CREATED',
          entityType: 'Faculty',
          entityId: created.id,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return created;
    });

    res.status(201).json({ faculty });
  }),
);

facultyRouter.patch(
  '/:id',
  requirePermission(PERMISSIONS.FACULTY_MANAGE),
  asyncHandler(async (req, res) => {
    const id = parseIntId(req.params.id, 'faculty ID');
    const body = parseBody(
      z.object({
        designation: z.string().trim().min(2).max(100).optional(),
        specialization: z.string().trim().max(150).nullable().optional(),
        officeRoom: z.string().trim().max(50).nullable().optional(),
        status: z.nativeEnum(FacultyStatus).optional(),
      }),
      req.body,
    );
    const faculty = await prisma.faculty.update({ where: { id }, data: body });
    res.json({ faculty });
  }),
);
