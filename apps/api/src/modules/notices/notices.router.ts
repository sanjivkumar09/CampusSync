import { NoticeAudience, NoticeStatus, Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { PERMISSIONS, ROLES } from '@campussync/shared';
import { prisma } from '../../config/prisma.js';
import { authenticate, hasPermission, hasRole, requireCsrf } from '../../middleware/auth.js';
import { recordAudit } from '../../utils/audit.js';
import { Errors } from '../../utils/errors.js';
import { asyncHandler, parseBody, parseIntId } from '../../utils/http.js';

export const noticesRouter = Router();
noticesRouter.use(authenticate, requireCsrf);

noticesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const includeArchived = req.query.includeArchived === 'true';

    if (hasRole(auth, ROLES.ADMIN) || hasRole(auth, ROLES.EXAM_CELL)) {
      const items = await prisma.notice.findMany({
        where: includeArchived ? {} : { status: { not: NoticeStatus.ARCHIVED } },
        include: {
          author: { select: { id: true, fullName: true } },
          subject: { select: { id: true, code: true, title: true } },
          department: { select: { id: true, code: true, name: true } },
        },
        orderBy: { id: 'desc' },
      });
      res.json({ items });
      return;
    }

    if (hasRole(auth, ROLES.FACULTY) && auth.facultyId) {
      const assignments = await prisma.facultyAssignment.findMany({
        where: { facultyId: auth.facultyId, status: 'ACTIVE' },
        select: { subjectId: true },
      });
      const assignedIds = assignments.map((a) => a.subjectId);
      const items = await prisma.notice.findMany({
        where: {
          OR: [
            { authorId: auth.userId, ...(includeArchived ? {} : { status: { not: NoticeStatus.ARCHIVED } }) },
            {
              status: NoticeStatus.PUBLISHED,
              targetAudience: { in: [NoticeAudience.ALL, NoticeAudience.FACULTY] },
            },
            {
              status: NoticeStatus.PUBLISHED,
              subjectId: { in: assignedIds.length ? assignedIds : [-1] },
            },
          ],
        },
        include: {
          author: { select: { id: true, fullName: true } },
          subject: { select: { id: true, code: true, title: true } },
          department: { select: { id: true, code: true, name: true } },
        },
        orderBy: { id: 'desc' },
      });
      res.json({ items });
      return;
    }

    // Student visibility: ALL, STUDENT (scoped to own department/enrolled subjects if set)
    let enrolledSubjectIds: number[] = [];
    let studentDeptId: number | null = null;
    if (auth.studentId) {
      const st = await prisma.student.findUnique({
        where: { id: auth.studentId },
        select: {
          departmentId: true,
          enrollments: { where: { status: 'ACTIVE' }, select: { subjectId: true } },
        },
      });
      studentDeptId = st?.departmentId ?? null;
      enrolledSubjectIds = st?.enrollments.map((e) => e.subjectId) ?? [];
    }

    const where: Prisma.NoticeWhereInput = {
      status: NoticeStatus.PUBLISHED,
      targetAudience: { in: [NoticeAudience.ALL, NoticeAudience.STUDENT] },
      AND: [
        { OR: [{ departmentId: null }, ...(studentDeptId ? [{ departmentId: studentDeptId }] : [])] },
        {
          OR: [
            { subjectId: null },
            { subjectId: { in: enrolledSubjectIds.length ? enrolledSubjectIds : [-1] } },
          ],
        },
      ],
    };

    const items = await prisma.notice.findMany({
      where,
      include: {
        author: { select: { id: true, fullName: true } },
        subject: { select: { id: true, code: true, title: true } },
        department: { select: { id: true, code: true, name: true } },
      },
      orderBy: { id: 'desc' },
    });
    res.json({ items });
  }),
);

const createNoticeSchema = z.object({
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(5).max(4000),
  targetAudience: z.enum(['ALL', 'STUDENT', 'FACULTY', 'ADMIN', 'EXAM_CELL']).default('ALL'),
  departmentId: z.number().int().positive().nullable().optional(),
  subjectId: z.number().int().positive().nullable().optional(),
  sectionId: z.number().int().positive().nullable().optional(),
  status: z.enum(['DRAFT', 'PUBLISHED']).default('PUBLISHED'),
});

noticesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const canPublishAll = hasPermission(auth, PERMISSIONS.NOTICES_PUBLISH_ALL);
    const canPublishCourse = hasPermission(auth, PERMISSIONS.NOTICES_PUBLISH_COURSE);

    if (!canPublishAll && !canPublishCourse) {
      throw Errors.forbidden('You do not have permission to publish announcements.');
    }

    const body = parseBody(createNoticeSchema, req.body);

    if (!canPublishAll) {
      // Faculty restricted strictly to assigned subject + STUDENT audience
      if (!auth.facultyId || !body.subjectId) {
        throw Errors.badRequest('Faculty notices must target an assigned subject.');
      }
      if (body.targetAudience !== 'STUDENT') {
        throw Errors.forbidden('Faculty cannot publish university-wide or non-student notices.');
      }
      const assignment = await prisma.facultyAssignment.findFirst({
        where: { facultyId: auth.facultyId, subjectId: body.subjectId, status: 'ACTIVE' },
      });
      if (!assignment) {
        throw Errors.forbidden('You are not assigned to the selected subject.');
      }
    }

    const notice = await prisma.$transaction(async (tx) => {
      const created = await tx.notice.create({
        data: {
          title: body.title,
          body: body.body,
          targetAudience: body.targetAudience,
          departmentId: body.departmentId ?? null,
          subjectId: body.subjectId ?? null,
          sectionId: body.sectionId ?? null,
          authorId: auth.userId,
          status: body.status,
          publishedAt: body.status === 'PUBLISHED' ? new Date() : null,
        },
        include: {
          author: { select: { id: true, fullName: true } },
          subject: { select: { id: true, code: true, title: true } },
        },
      });
      await recordAudit(
        {
          actorId: auth.userId,
          actorRole: auth.roles.join(','),
          action: 'NOTICE_CREATED',
          entityType: 'Notice',
          entityId: created.id,
          details: { targetAudience: body.targetAudience, subjectId: body.subjectId ?? null },
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return created;
    });

    res.status(201).json({ notice });
  }),
);

const updateNoticeSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  body: z.string().trim().min(5).max(4000).optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
});

noticesRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const id = parseIntId(req.params.id, 'notice ID');
    const existing = await prisma.notice.findUnique({ where: { id } });
    if (!existing) throw Errors.notFound('Notice not found');

    const canManageAll = hasPermission(auth, PERMISSIONS.NOTICES_PUBLISH_ALL);
    if (!canManageAll && existing.authorId !== auth.userId) {
      throw Errors.forbidden('You can only modify notices you authored.');
    }

    const body = parseBody(updateNoticeSchema, req.body);
    const updated = await prisma.$transaction(async (tx) => {
      const rec = await tx.notice.update({
        where: { id },
        data: {
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.body !== undefined ? { body: body.body } : {}),
          ...(body.status !== undefined
            ? {
                status: body.status,
                ...(body.status === 'PUBLISHED' && !existing.publishedAt ? { publishedAt: new Date() } : {}),
              }
            : {}),
        },
      });
      await recordAudit(
        {
          actorId: auth.userId,
          actorRole: auth.roles.join(','),
          action: 'NOTICE_UPDATED',
          entityType: 'Notice',
          entityId: id,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return rec;
    });

    res.json({ notice: updated });
  }),
);
