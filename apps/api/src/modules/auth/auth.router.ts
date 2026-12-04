import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { changePasswordSchema, loginSchema } from '@campussync/shared';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { authenticate, requireCsrf, SESSION_COOKIE_NAME } from '../../middleware/auth.js';
import { recordAudit } from '../../utils/audit.js';
import { Errors } from '../../utils/errors.js';
import { asyncHandler, parseBody } from '../../utils/http.js';
import { generateOpaqueToken, hashPassword, sha256Hex, verifyPassword } from '../../utils/password.js';
import { withSerializableTransaction } from '../../utils/tx.js';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.NODE_ENV === 'test' ? 100 : 15,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) => next(Errors.tooMany('Too many failed sign-in attempts. Please wait one minute.')),
});

function setSessionCookie(res: import('express').Response, rawToken: string, maxAgeMs: number) {
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    path: '/',
    maxAge: maxAgeMs,
  });
}

authRouter.get(
  '/config',
  asyncHandler(async (_req, res) => {
    const inst = await prisma.systemConfig.findUnique({ where: { key: 'institution_name' } }).catch(() => null);
    res.json({
      demoMode: env.DEMO_MODE,
      institutionName: inst?.value ?? 'CampusSync University',
    });
  }),
);

authRouter.post(
  '/login',
  loginLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(loginSchema, req.body);
    const email = body.email.toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        roles: {
          include: {
            role: {
              include: {
                permissions: { include: { permission: true } },
              },
            },
          },
        },
        studentProfile: { select: { id: true, enrollmentNumber: true } },
        facultyProfile: { select: { id: true, employeeCode: true } },
      },
    });

    if (!user || !verifyPassword(body.password, user.passwordHash)) {
      await recordAudit({
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        details: { email },
        ipAddress: req.ip ?? null,
      }).catch(() => undefined);
      throw Errors.unauthorized('Invalid email or password.');
    }

    if (user.status !== 'ACTIVE') {
      throw Errors.forbidden('Account is inactive or suspended. Contact the university administrator.');
    }

    if (!env.DEMO_MODE && user.email.toLowerCase().endsWith('@demo.test')) {
      throw Errors.forbidden('Demonstration accounts are disabled in institutional production mode.');
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = sha256Hex(rawToken);
    const csrfToken = generateOpaqueToken(24);
    const ttlMs = env.SESSION_TTL_HOURS * 60 * 60 * 1000;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlMs);
    const sessionId = generateOpaqueToken(16);

    await withSerializableTransaction(async (tx) => {
      // Prune expired sessions for this user on login
      await tx.session.deleteMany({
        where: { userId: user.id, expiresAt: { lte: now } },
      });

      await tx.session.create({
        data: {
          id: sessionId,
          userId: user.id,
          tokenHash,
          csrfToken,
          userAgent: req.header('user-agent')?.slice(0, 250) ?? null,
          ipAddress: req.ip ?? null,
          expiresAt,
        },
      });
      await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: now },
      });
      await recordAudit(
        {
          actorId: user.id,
          actorRole: user.roles.map((r) => r.role.code).join(','),
          action: 'AUTH_LOGIN_SUCCESS',
          entityType: 'Session',
          entityId: sessionId,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
    }, 5);

    setSessionCookie(res, rawToken, ttlMs);

    const roles = user.roles.map((ur) => ur.role.code);
    const permissions = [
      ...new Set(user.roles.flatMap((ur) => ur.role.permissions.map((rp) => rp.permission.code))),
    ];

    res.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        mustChangePassword: user.mustChangePassword,
        roles,
        permissions,
        studentId: user.studentProfile?.id ?? null,
        facultyId: user.facultyProfile?.id ?? null,
        demoMode: env.DEMO_MODE,
      },
      csrfToken,
    });
  }),
);

authRouter.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        status: true,
        mustChangePassword: true,
        lastLoginAt: true,
      },
    });
    res.json({
      user: {
        ...user,
        roles: auth.roles,
        permissions: auth.permissions,
        studentId: auth.studentId,
        facultyId: auth.facultyId,
        demoMode: env.DEMO_MODE,
      },
      csrfToken: auth.csrfToken,
    });
  }),
);

authRouter.post(
  '/logout',
  authenticate,
  requireCsrf,
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    await prisma.$transaction(async (tx) => {
      await tx.session.update({
        where: { id: auth.sessionId },
        data: { revokedAt: new Date() },
      });
      await recordAudit(
        {
          actorId: auth.userId,
          actorRole: auth.roles.join(','),
          action: 'AUTH_LOGOUT',
          entityType: 'Session',
          entityId: auth.sessionId,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
    });
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.json({ ok: true });
  }),
);

authRouter.post(
  '/change-password',
  authenticate,
  requireCsrf,
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const body = parseBody(changePasswordSchema, req.body);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: auth.userId } });
    if (!verifyPassword(body.currentPassword, user.passwordHash)) {
      throw Errors.badRequest('Current password is incorrect.');
    }

    const newHash = hashPassword(body.newPassword);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: auth.userId },
        data: { passwordHash: newHash, mustChangePassword: false },
      });
      await tx.session.updateMany({
        where: { userId: auth.userId, id: { not: auth.sessionId }, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await recordAudit(
        {
          actorId: auth.userId,
          actorRole: auth.roles.join(','),
          action: 'AUTH_PASSWORD_CHANGED',
          entityType: 'User',
          entityId: auth.userId,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
    });

    res.json({ ok: true });
  }),
);

const completeResetSchema = z.object({
  token: z.string().min(16),
  newPassword: changePasswordSchema.shape.newPassword,
});

authRouter.post(
  '/reset-password',
  loginLimiter,
  asyncHandler(async (req, res) => {
    const body = parseBody(completeResetSchema, req.body);
    const tokenHash = sha256Hex(body.token);
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      // Atomic conditional consumption inside transaction prevents concurrent token reuse
      const consumed = await tx.passwordResetToken.updateMany({
        where: {
          tokenHash,
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });

      if (consumed.count !== 1) {
        throw Errors.badRequest('Recovery token is invalid, expired, or has already been used.');
      }

      const record = await tx.passwordResetToken.findUniqueOrThrow({
        where: { tokenHash },
        select: { userId: true },
      });

      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash: hashPassword(body.newPassword), mustChangePassword: false },
      });

      await tx.session.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: now },
      });

      await recordAudit(
        {
          actorId: record.userId,
          action: 'AUTH_PASSWORD_RESET_COMPLETED',
          entityType: 'User',
          entityId: record.userId,
          ipAddress: req.ip ?? null,
        },
        tx,
      );
    });

    res.json({ ok: true });
  }),
);
