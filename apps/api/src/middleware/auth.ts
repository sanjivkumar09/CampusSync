import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError, Errors } from '../utils/errors.js';
import { sha256Hex } from '../utils/password.js';

export const SESSION_COOKIE_NAME = 'campussync_sid';

export interface AuthContext {
  userId: number;
  email: string;
  fullName: string;
  mustChangePassword: boolean;
  roles: string[];
  permissions: string[];
  sessionId: string;
  csrfToken: string;
  studentId: number | null;
  facultyId: number | null;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    if (!rawToken || !/^[a-f0-9]{64}$/.test(rawToken)) {
      throw Errors.unauthorized();
    }

    const tokenHash = sha256Hex(rawToken);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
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
            studentProfile: { select: { id: true } },
            facultyProfile: { select: { id: true } },
          },
        },
      },
    });

    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
      throw Errors.unauthorized('Session expired or invalid. Please sign in again.');
    }

    if (session.user.status !== 'ACTIVE') {
      throw Errors.forbidden('Your account is currently inactive. Contact the university administrator.');
    }

    if (!env.DEMO_MODE && session.user.email.toLowerCase().endsWith('@demo.test')) {
      throw Errors.forbidden('Demonstration accounts are disabled in institutional production mode.');
    }

    const roles = session.user.roles.map((ur) => ur.role.code);
    const permSet = new Set<string>();
    for (const ur of session.user.roles) {
      for (const rp of ur.role.permissions) {
        permSet.add(rp.permission.code);
      }
    }

    req.auth = {
      userId: session.user.id,
      email: session.user.email,
      fullName: session.user.fullName,
      mustChangePassword: session.user.mustChangePassword,
      roles,
      permissions: [...permSet],
      sessionId: session.id,
      csrfToken: session.csrfToken,
      studentId: session.user.studentProfile?.id ?? null,
      facultyId: session.user.facultyProfile?.id ?? null,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requirePasswordChanged(req: Request, _res: Response, next: NextFunction): void {
  if (req.auth?.mustChangePassword) {
    next(
      new AppError(
        403,
        'PASSWORD_CHANGE_REQUIRED',
        'You must change your temporary password before accessing institutional resources.',
      ),
    );
    return;
  }
  next();
}

export function requireCsrf(req: Request, _res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const headerToken = req.header('x-csrf-token');
  if (!req.auth || !headerToken || headerToken !== req.auth.csrfToken) {
    next(Errors.forbidden('Invalid or missing CSRF token'));
    return;
  }
  next();
}

export function requireRole(...allowedRoles: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(Errors.unauthorized());
      return;
    }
    const ok = req.auth.roles.some((r) => allowedRoles.includes(r));
    if (!ok) {
      next(Errors.forbidden());
      return;
    }
    next();
  };
}

export function requirePermission(...requiredPermissions: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(Errors.unauthorized());
      return;
    }
    const ok = requiredPermissions.some((p) => req.auth!.permissions.includes(p));
    if (!ok) {
      next(Errors.forbidden());
      return;
    }
    next();
  };
}

export function hasRole(auth: AuthContext, role: string): boolean {
  return auth.roles.includes(role);
}

export function hasPermission(auth: AuthContext, permission: string): boolean {
  return auth.permissions.includes(permission);
}
