import { z } from 'zod';

export const ROLES = {
  ADMIN: 'ADMIN',
  EXAM_CELL: 'EXAM_CELL',
  FACULTY: 'FACULTY',
  STUDENT: 'STUDENT',
} as const;

export type RoleCode = (typeof ROLES)[keyof typeof ROLES];

export const PERMISSIONS = {
  ACADEMIC_MANAGE: 'academic.manage',
  STUDENTS_READ: 'students.read',
  STUDENTS_WRITE: 'students.write',
  FACULTY_MANAGE: 'faculty.manage',
  TIMETABLE_MANAGE: 'timetable.manage',
  ATTENDANCE_MARK: 'attendance.mark',
  ATTENDANCE_CORRECT: 'attendance.correct',
  EXAMS_CONFIGURE: 'exams.configure',
  EXAMS_REVIEW: 'exams.review',
  EXAMS_SCHEDULE: 'exams.schedule',
  RESULTS_ENTER: 'results.enter',
  RESULTS_VERIFY: 'results.verify',
  RESULTS_PUBLISH: 'results.publish',
  RESULTS_CORRECT: 'results.correct',
  NOTICES_PUBLISH_ALL: 'notices.publish_all',
  NOTICES_PUBLISH_COURSE: 'notices.publish_course',
  SETTINGS_MANAGE: 'settings.manage',
  AUDIT_READ: 'audit.read',
  USERS_MANAGE: 'users.manage',
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Username must be at least 3 characters')
  .max(64, 'Username must be at most 64 characters')
  .regex(
    /^[a-z0-9][a-z0-9._-]*$/,
    'Username must start with a letter or digit and use only letters, digits, dots, underscores, or hyphens',
  );

export function deriveUsername(seed: string): string {
  const cleaned = seed
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
    .slice(0, 64);
  if (cleaned.length >= 3) return cleaned;
  return `user-${cleaned || 'acct'}`.slice(0, 64);
}

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Enter your username or email').max(191),
  password: z.string().min(1, 'Password is required'),
});

export const strongPasswordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .max(128)
  .regex(/[A-Z]/, 'Include at least one uppercase letter')
  .regex(/[a-z]/, 'Include at least one lowercase letter')
  .regex(/[0-9]/, 'Include at least one number');

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(1, 'Password is required').max(128),
});

export const timeStringSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:MM (24-hour)');

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, 'Invalid calendar date');

export const INSTITUTION_TIMEZONE = 'Asia/Kolkata';

export function getKolkataDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: INSTITUTION_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function getKolkataWeekdayCode(
  date: Date = new Date(),
): 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | null {
  const short = new Intl.DateTimeFormat('en-US', {
    timeZone: INSTITUTION_TIMEZONE,
    weekday: 'short',
  })
    .format(date)
    .toUpperCase();
  if (short === 'MON' || short === 'TUE' || short === 'WED' || short === 'THU' || short === 'FRI' || short === 'SAT') {
    return short;
  }
  return null;
}

export function getKolkataAgeDays(isoDate: string, referenceDate: Date = new Date()): number {
  const todayIso = getKolkataDateString(referenceDate);
  const todayMs = Date.parse(`${todayIso}T00:00:00.000Z`);
  const targetMs = Date.parse(`${isoDate}T00:00:00.000Z`);
  return Math.floor((todayMs - targetMs) / (1000 * 60 * 60 * 24));
}

export interface GradingBracket {
  minPercentage: number;
  maxPercentage: number;
  gradeLetter: string;
  gradePoint: number;
  isPassing: boolean;
}

export function computeGrade(
  marksObtained: number,
  maxMarks: number,
  passingMarks: number,
  rules: GradingBracket[],
): { percentage: number; gradeLetter: string; gradePoint: number; isPass: boolean } {
  if (maxMarks <= 0) {
    throw new Error('maxMarks must be positive');
  }
  const percentage = Number(((marksObtained / maxMarks) * 100).toFixed(2));
  const sorted = [...rules].sort((a, b) => b.minPercentage - a.minPercentage);
  const matched = sorted.find(
    (r) => percentage >= r.minPercentage && percentage <= r.maxPercentage,
  );
  const passedByMarks = marksObtained >= passingMarks;
  if (!matched) {
    return {
      percentage,
      gradeLetter: passedByMarks ? 'P' : 'F',
      gradePoint: passedByMarks ? 4.0 : 0.0,
      isPass: passedByMarks,
    };
  }
  const isPass = passedByMarks && matched.isPassing;
  return {
    percentage,
    gradeLetter: isPass ? matched.gradeLetter : 'F',
    gradePoint: isPass ? matched.gradePoint : 0.0,
    isPass,
  };
}

export function computeWeightedGpa(
  items: Array<{ credits: number; gradePoint: number }>,
): number | null {
  const totalCredits = items.reduce((sum, item) => sum + item.credits, 0);
  if (totalCredits <= 0) return null;
  const weighted = items.reduce((sum, item) => sum + item.credits * item.gradePoint, 0);
  return Number((weighted / totalCredits).toFixed(2));
}
