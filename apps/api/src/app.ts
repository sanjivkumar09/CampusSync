import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env, resolveTrustProxy } from './config/env.js';
import { verifyDatabaseConnection } from './config/prisma.js';
import { authenticate, requireCsrf, requirePasswordChanged } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { academicRouter } from './modules/academic/academic.router.js';
import { attendanceRouter } from './modules/attendance/attendance.router.js';
import { auditRouter } from './modules/audit/audit.router.js';
import { authRouter } from './modules/auth/auth.router.js';
import { examinationsRouter } from './modules/examinations/examinations.router.js';
import { facultyRouter } from './modules/faculty/faculty.router.js';
import { noticesRouter } from './modules/notices/notices.router.js';
import { resultsRouter } from './modules/results/results.router.js';
import { studentsRouter } from './modules/students/students.router.js';
import { usersRouter } from './modules/users/users.router.js';
import { Errors } from './utils/errors.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', resolveTrustProxy());

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:'],
          frameAncestors: ["'none'"],
        },
      },
    }),
  );

  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean),
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  app.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/v1/health', async (_req, res) => {
    try {
      await verifyDatabaseConnection();
      res.json({ status: 'ok', database: 'mysql', timestamp: new Date().toISOString() });
    } catch {
      res.status(503).json({
        status: 'degraded',
        database: 'unreachable',
        error: 'MySQL database connection failed',
      });
    }
  });

  app.use('/api/v1/auth', authRouter);

  // Single authoritative auth, password-compliance, and CSRF guard across all domain APIs
  const protectedChain = [authenticate, requirePasswordChanged, requireCsrf];
  app.use('/api/v1/users', ...protectedChain, usersRouter);
  app.use('/api/v1/academic', ...protectedChain, academicRouter);
  app.use('/api/v1/students', ...protectedChain, studentsRouter);
  app.use('/api/v1/faculty', ...protectedChain, facultyRouter);
  app.use('/api/v1/attendance', ...protectedChain, attendanceRouter);
  app.use('/api/v1/examinations', ...protectedChain, examinationsRouter);
  app.use('/api/v1/results', ...protectedChain, resultsRouter);
  app.use('/api/v1/notices', ...protectedChain, noticesRouter);
  app.use('/api/v1/audit-logs', ...protectedChain, auditRouter);

  if (env.SERVE_STATIC_WEB) {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const webDist = path.resolve(__dirname, '../../web/dist');
    if (existsSync(webDist)) {
      app.use(express.static(webDist));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/')) {
          next(Errors.notFound('API endpoint not found'));
          return;
        }
        res.sendFile(path.join(webDist, 'index.html'));
      });
    }
  }

  app.use('/api', (_req, _res, next) => {
    next(Errors.notFound('API endpoint not found'));
  });

  app.use(errorHandler);
  return app;
}
