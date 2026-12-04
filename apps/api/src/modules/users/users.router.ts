import { Prisma, UserStatus } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { deriveUsername, PERMISSIONS, usernameSchema } from '@campussync/shared';
import { prisma } from '../../config/prisma.js';
import { requirePermission } from '../../middleware/auth.js';
import { recordAudit } from '../../utils/audit.js';
import { Errors } from '../../utils/errors.js';
import { asyncHandler, parseBody, parseIntId } from '../../utils/http.js';
import { paginatedResult, parsePagination } from '../../utils/pagination.js';
import { generateOpaqueToken, hashPassword, sha256Hex } from '../../utils/password.js';

export const usersRouter = Router();

usersRouter.get(
  '/',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  asyncHandler(async (req, res) => {
    const pg = parsePagination(req);
    const statusFilter = typeof req.query.status === 'string' && req.query.status ? (req.query.status as UserStatus) : undefined;
    const roleFilter = typeof req.query.role === 'string' && req.query.role ? req.query.role : undefined;

    const where: Prisma.UserWhereInput = {
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(roleFilter ? { roles: { some: { role: { code: roleFilter } } } } : {}),
      ...(pg.search
        ? {
            OR: [
              { fullName: { contains: pg.search } },
              { username: { contains: pg.search } },
              { email: { contains: pg.search } },
            ],
          }
        : {}),
    };

    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        skip: pg.skip,
        take: pg.take,
        orderBy: { id: 'desc' },
        select: {
          id: true,
          username: true,
          email: true,
          fullName: true,
          phone: true,
          status: true,
          mustChangePassword: true,
          lastLoginAt: true,
          createdAt: true,
          roles: { include: { role: { select: { id: true, code: true, name: true } } } },
        },
      }),
    ]);

    res.json(paginatedResult(users, total, pg));
  }),
);

usersRouter.get(
  '/roles',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  asyncHandler(async (_req, res) => {
    const [roles, permissions] = await Promise.all([
      prisma.role.findMany({
        include: { permissions: { include: { permission: true } } },
        orderBy: { id: 'asc' },
      }),
      prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { code: 'asc' }] }),
    ]);
    res.json({ roles, permissions });
  }),
);

const createUserSchema = z.object({
  username: usernameSchema.optional(),
  email: z.string().trim().email(),
  fullName: z.string().trim().min(2).max(150),
  phone: z.string().trim().max(30).optional(),
  password: z.string().min(12).max(128),
  roleCodes: z.array(z.string().min(1)).min(1),
});

usersRouter.post(
  '/',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  asyncHandler(async (req, res) => {
    const body = parseBody(createUserSchema, req.body);
    const roles = await prisma.role.findMany({ where: { code: { in: body.roleCodes } } });
    if (roles.length !== body.roleCodes.length) {
      throw Errors.badRequest('One or more specified roles do not exist.');
    }

    const emailLower = body.email.toLowerCase();
    const resolvedUsername = body.username ?? deriveUsername(emailLower.split('@')[0] ?? emailLower);

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          username: resolvedUsername,
          email: emailLower,
          fullName: body.fullName,
          phone: body.phone ?? null,
          passwordHash: hashPassword(body.password),
          mustChangePassword: true,
          roles: {
            create: roles.map((r) => ({ roleId: r.id })),
          },
        },
        select: { id: true, username: true, email: true, fullName: true, status: true },
      });
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'USER_CREATED',
          entityType: 'User',
          entityId: created.id,
          details: { roleCodes: body.roleCodes },
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return created;
    });

    res.status(201).json({ user });
  }),
);

const updateStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']),
});

usersRouter.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  asyncHandler(async (req, res) => {
    const id = parseIntId(req.params.id, 'user ID');
    const body = parseBody(updateStatusSchema, req.body);

    if (id === req.auth!.userId && body.status !== 'ACTIVE') {
      throw Errors.badRequest('You cannot deactivate your own active administrator account.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id },
        data: { status: body.status },
        select: { id: true, email: true, fullName: true, status: true },
      });
      if (body.status !== 'ACTIVE') {
        await tx.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'USER_STATUS_UPDATED',
          entityType: 'User',
          entityId: id,
          details: { status: body.status },
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return u;
    });

    res.json({ user: updated });
  }),
);

const updateRolePermissionsSchema = z.object({
  permissionCodes: z.array(z.string()),
});

usersRouter.put(
  '/roles/:roleId/permissions',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  asyncHandler(async (req, res) => {
    const roleId = parseIntId(req.params.roleId, 'role ID');
    const body = parseBody(updateRolePermissionsSchema, req.body);

    const role = await prisma.role.findUnique({ where: { id: roleId } });
    if (!role) throw Errors.notFound('Role not found');
    if (role.code === 'ADMIN') {
      throw Errors.badRequest('Core ADMIN role permissions cannot be stripped.');
    }

    const perms = await prisma.permission.findMany({ where: { code: { in: body.permissionCodes } } });
    await prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId } });
      if (perms.length > 0) {
        await tx.rolePermission.createMany({
          data: perms.map((p) => ({ roleId, permissionId: p.id })),
        });
      }
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'ROLE_PERMISSIONS_UPDATED',
          entityType: 'Role',
          entityId: roleId,
          details: { permissionCodes: perms.map((p) => p.code) },
          ipAddress: req.ip ?? null,
        },
        tx,
      );
    });

    res.json({ ok: true });
  }),
);

usersRouter.post(
  '/:id/reset-token',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  asyncHandler(async (req, res) => {
    const id = parseIntId(req.params.id, 'user ID');
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) throw Errors.notFound('User not found');

    const rawToken = generateOpaqueToken(24);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    await prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.create({
        data: {
          userId: id,
          tokenHash: sha256Hex(rawToken),
          issuedById: req.auth!.userId,
          expiresAt,
        },
      });
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'PASSWORD_RESET_TOKEN_ISSUED',
          entityType: 'User',
          entityId: id,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
    });

    res.status(201).json({
      recoveryToken: rawToken,
      expiresAt: expiresAt.toISOString(),
      note: 'Deliver this one-time recovery token securely to the account holder.',
    });
  }),
);
