import { describe, expect, it } from 'vitest';
import {
  changePasswordSchema,
  computeGrade,
  computeWeightedGpa,
  getKolkataAgeDays,
  getKolkataDateString,
  isoDateSchema,
  loginSchema,
  timeStringSchema,
} from '@campussync/shared';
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

  it('validates login and password complexity rules', () => {
    expect(loginSchema.safeParse({ email: 'student@demo.test', password: 'secret' }).success).toBe(true);
    expect(loginSchema.safeParse({ email: 'not-an-email', password: 'secret' }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ currentPassword: 'old', newPassword: 'short' }).success).toBe(false);
    expect(
      changePasswordSchema.safeParse({ currentPassword: 'old', newPassword: 'ValidPassword123' }).success,
    ).toBe(true);
  });

  it('hashes and verifies scrypt passwords using salt:hash format', () => {
    const hashed = hashPassword('CampusDemo123!');
    expect(hashed.split(':')).toHaveLength(2);
    expect(verifyPassword('CampusDemo123!', hashed)).toBe(true);
    expect(verifyPassword('WrongPassword', hashed)).toBe(false);
  });

  it('computes Asia/Kolkata institutional calendar dates deterministically', () => {
    // 2026-12-03 20:00 UTC is 2026-12-04 01:30 IST
    const utcNight = new Date('2026-12-03T20:00:00.000Z');
    expect(getKolkataDateString(utcNight)).toBe('2026-12-04');
    expect(getKolkataAgeDays('2026-12-01', utcNight)).toBe(3);
  });
});
