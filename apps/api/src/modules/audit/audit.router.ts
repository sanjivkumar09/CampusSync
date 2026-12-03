import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { PERMISSIONS } from '@campussync/shared';
import { prisma } from '../../config/prisma.js';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/http.js';
import { paginatedResult, parsePagination } from '../../utils/pagination.js';

export const auditRouter = Router();
auditRouter.use(authenticate, requirePermission(PERMISSIONS.AUDIT_READ));

auditRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const pg = parsePagination(req, 25, 100);
    const entityType = typeof req.query.entityType === 'string' && req.query.entityType ? req.query.entityType : undefined;
    const action = typeof req.query.action === 'string' && req.query.action ? req.query.action : undefined;

    const where: Prisma.AuditLogWhereInput = {
      ...(entityType ? { entityType } : {}),
      ...(action ? { action: { contains: action } } : {}),
      ...(pg.search
        ? {
            OR: [
              { action: { contains: pg.search } },
              { entityType: { contains: pg.search } },
              { actorRole: { contains: pg.search } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        skip: pg.skip,
        take: pg.take,
        orderBy: { id: 'desc' },
        include: { actor: { select: { id: true, fullName: true, email: true } } },
      }),
    ]);

    res.json(paginatedResult(items, total, pg));
  }),
);
