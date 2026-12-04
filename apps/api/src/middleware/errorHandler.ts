import { Prisma } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { log } from '../utils/logger.js';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Validation failed. Review the highlighted fields.',
        details: err.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      },
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const target = String(err.meta?.target ?? '');
      const message = target.includes('username')
        ? 'That username is already in use. Enter a different username or leave it blank to auto-generate.'
        : target.includes('email')
          ? 'An account with this email address already exists.'
          : target.includes('employeeCode')
            ? 'A faculty member with this employee code already exists.'
            : target.includes('enrollmentNumber')
              ? 'A student with this enrollment number already exists.'
              : 'A record with this unique identifier already exists.';
      res.status(409).json({
        error: {
          code: 'DUPLICATE_RECORD',
          message,
        },
      });
      return;
    }
    if (err.code === 'P2003') {
      res.status(409).json({
        error: {
          code: 'RELATIONAL_CONSTRAINT',
          message: 'Operation blocked by existing academic relationships. Archive the record instead.',
        },
      });
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json({
        error: {
          code: 'NOT_FOUND',
          message: 'Requested record was not found.',
        },
      });
      return;
    }
  }

  log('error', 'Unhandled API error', {
    method: req.method,
    path: req.originalUrl,
    message: err instanceof Error ? err.message : String(err),
  });

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message:
        env.NODE_ENV === 'production'
          ? 'An unexpected server error occurred.'
          : err instanceof Error
            ? err.message
            : 'Unexpected error',
    },
  });
}
