import { describe, expect, it } from 'vitest';
import {
  changePasswordSchema,
  computeGrade,
  computeWeightedGpa,
  deriveUsername,
  getKolkataAgeDays,
  getKolkataDateString,
  isoDateSchema,
  loginSchema,
  timeStringSchema,
  usernameSchema,
} from '@campussync/shared';
import { validateProductionEnv } from '../../apps/api/src/config/env.js';
import { hashPassword, verifyPassword } from '../../apps/api/src/utils/password.js';

const DEFAULT_RULES = [
  { minPercentage: 90, maxPercentage: 100, gradeLetter: 'O', gradePoint: 10, isPassing: true },
  { minPercentage: 80, maxPercentage: 89.99, gradeLetter: 'A+', gradePoint: 9, isPassing: true },
  { minPercentage: 70, maxPercentage: 79.99, gradeLetter: 'A', gradePoint: 8, isPassing: true },
  { minPercentage: 60, maxPercentage: 69.99, gradeLetter: 'B+', gradePoint: 7, isPassing: true },
  { minPercentage: 40, maxPercentage: 59.99, gradeLetter: 'P', gradePoint: 5, isPassing: true },
  { minPercentage: 0, maxPercentage: 39.99, gradeLetter: 'F', gradePoint: 0, isPassing: false },
];

describe('Shared domain validators and grading calculations', () => {
  it('computes grades accurately and enforces passing marks', () => {
    expect(computeGrade(92, 100, 40, DEFAULT_RULES)).toEqual({
      percentage: 92,
      gradeLetter: 'O',
      gradePoint: 10,
      isPass: true,
    });
    expect(computeGrade(35, 100, 40, DEFAULT_RULES)).toEqual({
      percentage: 35,
      gradeLetter: 'F',
      gradePoint: 0,
      isPass: false,
    });
    expect(computeGrade(45, 100, 50, DEFAULT_RULES).isPass).toBe(false);
  });

  it('computes credit-weighted SGPA/CGPA and handles zero credits safely', () => {
    expect(
      computeWeightedGpa([
        { credits: 4, gradePoint: 9 },
        { credits: 3, gradePoint: 8 },
      ]),
    ).toBe(8.57);
    expect(computeWeightedGpa([])).toBeNull();
  });

  it('validates ISO calendar dates and rejects impossible dates', () => {
    expect(isoDateSchema.safeParse('2026-12-03').success).toBe(true);
    expect(isoDateSchema.safeParse('2026-02-30').success).toBe(false);
    expect(timeStringSchema.safeParse('09:30').success).toBe(true);
    expect(timeStringSchema.safeParse('25:00').success).toBe(false);
  });

  it('validates unified identifier login, username rules, and password complexity', () => {
    expect(loginSchema.safeParse({ identifier: 'admin', password: 'secret' }).success).toBe(true);
    expect(loginSchema.safeParse({ identifier: 'user@university.edu', password: 'secret' }).success).toBe(true);
    expect(loginSchema.safeParse({ identifier: '', password: 'secret' }).success).toBe(false);
    expect(usernameSchema.safeParse('admin').success).toBe(true);
    expect(usernameSchema.safeParse('ab').success).toBe(false);
    expect(usernameSchema.safeParse('invalid space').success).toBe(false);
    expect(deriveUsername('CS-2026-0001')).toBe('cs-2026-0001');
    expect(changePasswordSchema.safeParse({ currentPassword: 'old', newPassword: '' }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ currentPassword: 'old', newPassword: '1234' }).success).toBe(true);
    expect(
      changePasswordSchema.safeParse({ currentPassword: 'old', newPassword: 'ValidPassword123' }).success,
    ).toBe(true);
  });

  it('hashes and verifies scrypt passwords using salt:hash format', () => {
    const hashed = hashPassword('StrongPass123!');
    expect(hashed.split(':')).toHaveLength(2);
    expect(verifyPassword('StrongPass123!', hashed)).toBe(true);
    expect(verifyPassword('WrongPassword', hashed)).toBe(false);
  });

  it('rejects weak bootstrap passwords and local bootstrap overrides in public production env', () => {
    const baseProd = {
      NODE_ENV: 'production' as const,
      HOST: '0.0.0.0',
      PORT: 4000,
      CORS_ORIGIN: 'https://erp.university.edu',
      SERVE_STATIC_WEB: true,
      TRUST_PROXY: '1',
      DATABASE_URL: 'mysql://u:p@localhost:3306/campussync',
      SESSION_SECRET: 'cryptographic_random_production_secret_64_chars_long_123456',
      SESSION_TTL_HOURS: 8,
      COOKIE_SECURE: true,
      LOCAL_BOOTSTRAP_ADMIN_ENABLED: false,
    };

    expect(() => validateProductionEnv(baseProd)).not.toThrow();
    expect(() =>
      validateProductionEnv({ ...baseProd, LOCAL_BOOTSTRAP_ADMIN_ENABLED: true }),
    ).toThrow(/LOCAL_BOOTSTRAP_ADMIN_ENABLED/);
    expect(() =>
      validateProductionEnv({ ...baseProd, BOOTSTRAP_ADMIN_PASSWORD: '1234' }),
    ).toThrow(/Weak BOOTSTRAP_ADMIN_PASSWORD/);
  });

  it('computes Asia/Kolkata institutional calendar dates deterministically', () => {
    // 2026-12-03 20:00 UTC is 2026-12-04 01:30 IST
    const utcNight = new Date('2026-12-03T20:00:00.000Z');
    expect(getKolkataDateString(utcNight)).toBe('2026-12-04');
    expect(getKolkataAgeDays('2026-12-01', utcNight)).toBe(3);
  });
});
