import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { Errors } from './errors.js';

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };
}

export function parseBody<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, body: unknown): T {
  return schema.parse(body);
}

export function parseIntId(raw: string | undefined, label = 'ID'): number {
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw Errors.badRequest(`Invalid ${label}`);
  }
  return id;
}
