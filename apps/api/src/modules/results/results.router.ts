import { ResultStatus } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { computeGrade, computeWeightedGpa, PERMISSIONS, ROLES } from '@campussync/shared';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { authenticate, hasPermission, hasRole, requireCsrf, requirePermission } from '../../middleware/auth.js';
import { recordAudit } from '../../utils/audit.js';
import { Errors } from '../../utils/errors.js';
import { asyncHandler, parseBody, parseIntId } from '../../utils/http.js';
import { buildPdfBuffer, drawInstitutionalHeader } from '../../utils/pdf.js';

export const resultsRouter = Router();
resultsRouter.use(authenticate, requireCsrf);

// List results (Students see ONLY their own PUBLISHED results; Staff see filtered DRAFT/VERIFIED/PUBLISHED)
resultsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const examSessionId = req.query.examSessionId ? Number(req.query.examSessionId) : undefined;
    const subjectId = req.query.subjectId ? Number(req.query.subjectId) : undefined;
    const status =
      typeof req.query.status === 'string' && req.query.status ? (req.query.status as ResultStatus) : undefined;

    const isStaff =
      hasPermission(auth, PERMISSIONS.RESULTS_ENTER) ||
      hasPermission(auth, PERMISSIONS.RESULTS_VERIFY) ||
      hasPermission(auth, PERMISSIONS.RESULTS_PUBLISH);

    if (!isStaff) {
      if (!auth.studentId) throw Errors.forbidden('Student profile missing.');
      const items = await prisma.result.findMany({
        where: {
          studentId: auth.studentId,
          status: ResultStatus.PUBLISHED,
          ...(examSessionId ? { examSessionId } : {}),
        },
        include: {
          examSession: { include: { academicSession: { select: { code: true, name: true } } } },
          subject: { include: { semester: { select: { number: true, name: true } } } },
        },
        orderBy: [{ examSessionId: 'desc' }, { subject: { code: 'asc' } }],
      });

      // Group by exam session to compute documented SGPA and cumulative CGPA
      const bySession = new Map<
        number,
        {
          examSessionId: number;
          examTitle: string;
          academicSession: string;
          semesterName: string;
          results: typeof items;
          sgpa: number | null;
        }
      >();

      for (const r of items) {
        const existing = bySession.get(r.examSessionId);
        if (existing) {
          existing.results.push(r);
        } else {
          bySession.set(r.examSessionId, {
            examSessionId: r.examSessionId,
            examTitle: r.examSession.title,
            academicSession: r.examSession.academicSession.code,
            semesterName: r.subject.semester.name,
            results: [r],
            sgpa: null,
          });
        }
      }

      const sessions = [...bySession.values()].map((s) => ({
        ...s,
        sgpa: computeWeightedGpa(
          s.results.map((r) => ({ credits: r.subject.credits, gradePoint: Number(r.gradePoint) })),
        ),
      }));

      const cgpa = computeWeightedGpa(
        items.map((r) => ({ credits: r.subject.credits, gradePoint: Number(r.gradePoint) })),
      );

      res.json({ items, sessions, cgpa });
      return;
    }

    const items = await prisma.result.findMany({
      where: {
        ...(examSessionId ? { examSessionId } : {}),
        ...(subjectId ? { subjectId } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        examSession: { select: { id: true, title: true } },
        subject: { select: { id: true, code: true, title: true, credits: true, maxMarks: true, passingMarks: true } },
        student: {
          include: {
            user: { select: { fullName: true } },
            program: { select: { code: true } },
            currentSemester: { select: { number: true } },
          },
        },
        corrections: { orderBy: { createdAt: 'desc' } },
      },
      orderBy: [{ examSessionId: 'desc' }, { student: { enrollmentNumber: 'asc' } }],
      take: 300,
    });

    res.json({ items });
  }),
);

// Bulk marks entry (Draft)
resultsRouter.post(
  '/bulk',
  requirePermission(PERMISSIONS.RESULTS_ENTER),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        examSessionId: z.number().int().positive(),
        subjectId: z.number().int().positive(),
        entries: z
          .array(
            z.object({
              studentId: z.number().int().positive(),
              marksObtained: z.number().min(0),
            }),
          )
          .min(1),
      }),
      req.body,
    );

    const [examSession, examSubject, subject, rules, enrolled] = await Promise.all([
      prisma.examSession.findUnique({ where: { id: body.examSessionId } }),
      prisma.examSubject.findUnique({
        where: { examSessionId_subjectId: { examSessionId: body.examSessionId, subjectId: body.subjectId } },
      }),
      prisma.subject.findUnique({ where: { id: body.subjectId } }),
      prisma.gradingRule.findMany(),
      prisma.enrollment.findMany({
        where: { subjectId: body.subjectId, status: { in: ['ACTIVE', 'COMPLETED'] } },
        select: { studentId: true },
      }),
    ]);

    if (!examSession) throw Errors.notFound('Examination session not found.');
    if (!subject) throw Errors.notFound('Subject not found.');

    const enrolledSet = new Set(enrolled.map((e) => e.studentId));
    for (const entry of body.entries) {
      if (!enrolledSet.has(entry.studentId)) {
        throw Errors.badRequest(`Student ID ${entry.studentId} is not enrolled in ${subject.code}.`);
      }
    }
    const maxMarks = examSubject?.maxMarks ?? subject.maxMarks;
    const passingMarks = examSubject?.passingMarks ?? subject.passingMarks;

    for (const entry of body.entries) {
      if (entry.marksObtained < 0 || entry.marksObtained > maxMarks) {
        throw Errors.badRequest(`Marks for student ${entry.studentId} must be between 0 and ${maxMarks}.`);
      }
    }

    const brackets = rules.map((r) => ({
      minPercentage: Number(r.minPercentage),
      maxPercentage: Number(r.maxPercentage),
      gradeLetter: r.gradeLetter,
      gradePoint: Number(r.gradePoint),
      isPassing: r.isPassing,
    }));

    const saved = await prisma.$transaction(async (tx) => {
      const ids: number[] = [];
      for (const entry of body.entries) {
        const existing = await tx.result.findUnique({
          where: {
            examSessionId_studentId_subjectId: {
              examSessionId: body.examSessionId,
              studentId: entry.studentId,
              subjectId: body.subjectId,
            },
          },
        });
        if (existing && existing.status === ResultStatus.PUBLISHED) {
          throw Errors.conflict(
            `Result for student ID ${entry.studentId} is already PUBLISHED. Use the controlled correction workflow.`,
          );
        }

        const graded = computeGrade(entry.marksObtained, maxMarks, passingMarks, brackets);
        const rec = await tx.result.upsert({
          where: {
            examSessionId_studentId_subjectId: {
              examSessionId: body.examSessionId,
              studentId: entry.studentId,
              subjectId: body.subjectId,
            },
          },
          update: {
            marksObtained: entry.marksObtained,
            maxMarks,
            passingMarks,
            gradeLetter: graded.gradeLetter,
            gradePoint: graded.gradePoint,
            isPass: graded.isPass,
            status: ResultStatus.DRAFT,
            verifiedById: null,
            verifiedAt: null,
          },
          create: {
            examSessionId: body.examSessionId,
            studentId: entry.studentId,
            subjectId: body.subjectId,
            marksObtained: entry.marksObtained,
            maxMarks,
            passingMarks,
            gradeLetter: graded.gradeLetter,
            gradePoint: graded.gradePoint,
            isPass: graded.isPass,
            status: ResultStatus.DRAFT,
            enteredById: req.auth!.userId,
          },
        });
        ids.push(rec.id);
      }

      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'RESULTS_DRAFT_SAVED',
          entityType: 'Result',
          details: { examSessionId: body.examSessionId, subjectId: body.subjectId, count: ids.length },
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return ids;
    });

    res.status(201).json({ count: saved.length });
  }),
);

// Verify Draft Results -> VERIFIED
resultsRouter.patch(
  '/verify',
  requirePermission(PERMISSIONS.RESULTS_VERIFY),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({ resultIds: z.array(z.number().int().positive()).min(1) }),
      req.body,
    );

    const updated = await prisma.$transaction(async (tx) => {
      const resUpdate = await tx.result.updateMany({
        where: { id: { in: body.resultIds }, status: ResultStatus.DRAFT },
        data: { status: ResultStatus.VERIFIED, verifiedById: req.auth!.userId, verifiedAt: new Date() },
      });
      if (resUpdate.count !== body.resultIds.length) {
        throw Errors.conflict('All selected results must be in DRAFT state to be verified.');
      }
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'RESULTS_VERIFIED',
          entityType: 'Result',
          details: { count: resUpdate.count },
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return resUpdate.count;
    });

    res.json({ verifiedCount: updated });
  }),
);

// Publish Verified Results -> PUBLISHED
resultsRouter.patch(
  '/publish',
  requirePermission(PERMISSIONS.RESULTS_PUBLISH),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({ resultIds: z.array(z.number().int().positive()).min(1) }),
      req.body,
    );

    const updated = await prisma.$transaction(async (tx) => {
      const resUpdate = await tx.result.updateMany({
        where: { id: { in: body.resultIds }, status: ResultStatus.VERIFIED },
        data: { status: ResultStatus.PUBLISHED, publishedById: req.auth!.userId, publishedAt: new Date() },
      });
      if (resUpdate.count !== body.resultIds.length) {
        throw Errors.conflict('All selected results must be VERIFIED before publication.');
      }
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'RESULTS_PUBLISHED',
          entityType: 'Result',
          details: { count: resUpdate.count },
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return resUpdate.count;
    });

    res.json({ publishedCount: updated });
  }),
);

// Controlled Post-Publication Correction
resultsRouter.post(
  '/:id/correct',
  requirePermission(PERMISSIONS.RESULTS_CORRECT),
  asyncHandler(async (req, res) => {
    const id = parseIntId(req.params.id, 'result ID');
    const body = parseBody(
      z.object({
        newMarks: z.number().min(0),
        reason: z.string().trim().min(5, 'Correction reason is required').max(300),
      }),
      req.body,
    );

    const rules = await prisma.gradingRule.findMany();
    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.result.findUnique({ where: { id } });
      if (!result) throw Errors.notFound('Result record not found.');
      if (result.status !== ResultStatus.PUBLISHED) {
        throw Errors.conflict('Only PUBLISHED results use the controlled correction workflow.');
      }
      if (body.newMarks > result.maxMarks) {
        throw Errors.badRequest(`Marks cannot exceed maximum (${result.maxMarks}).`);
      }

      const graded = computeGrade(
        body.newMarks,
        result.maxMarks,
        result.passingMarks,
        rules.map((r) => ({
          minPercentage: Number(r.minPercentage),
          maxPercentage: Number(r.maxPercentage),
          gradeLetter: r.gradeLetter,
          gradePoint: Number(r.gradePoint),
          isPassing: r.isPassing,
        })),
      );

      await tx.resultCorrectionLog.create({
        data: {
          resultId: id,
          previousMarks: result.marksObtained,
          newMarks: body.newMarks,
          reason: body.reason,
          correctedById: req.auth!.userId,
        },
      });
      const rec = await tx.result.update({
        where: { id },
        data: {
          marksObtained: body.newMarks,
          gradeLetter: graded.gradeLetter,
          gradePoint: graded.gradePoint,
          isPass: graded.isPass,
          correctionReason: body.reason,
        },
      });
      await recordAudit(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.roles.join(','),
          action: 'PUBLISHED_RESULT_CORRECTED',
          entityType: 'Result',
          entityId: id,
          details: { previousMarks: Number(result.marksObtained), newMarks: body.newMarks, reason: body.reason },
          ipAddress: req.ip ?? null,
        },
        tx,
      );
      return rec;
    });

    res.json({ item: updated });
  }),
);

// Downloadable PDF Grade Report for a student's published exam results
resultsRouter.get(
  '/report/:examSessionId/pdf',
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    const examSessionId = parseIntId(req.params.examSessionId, 'exam session ID');
    const studentIdQuery = req.query.studentId ? Number(req.query.studentId) : auth.studentId;
    if (!studentIdQuery) throw Errors.badRequest('Student ID is required.');

    const canAdminView = hasPermission(auth, PERMISSIONS.RESULTS_PUBLISH) || hasRole(auth, ROLES.ADMIN);
    if (!canAdminView && auth.studentId !== studentIdQuery) {
      throw Errors.forbidden('Access denied to another student grade report.');
    }

    const [student, exam, items, instCfg] = await Promise.all([
      prisma.student.findUniqueOrThrow({
        where: { id: studentIdQuery },
        include: {
          user: { select: { fullName: true } },
          program: true,
          department: true,
          currentSemester: true,
        },
      }),
      prisma.examSession.findUniqueOrThrow({
        where: { id: examSessionId },
        include: { academicSession: true },
      }),
      prisma.result.findMany({
        where: { studentId: studentIdQuery, examSessionId, status: ResultStatus.PUBLISHED },
        include: { subject: true },
        orderBy: { subject: { code: 'asc' } },
      }),
      prisma.systemConfig.findUnique({ where: { key: 'institution_name' } }),
    ]);

    if (items.length === 0) {
      throw Errors.notFound('No published results found for this examination session.');
    }

    const sgpa = computeWeightedGpa(
      items.map((r) => ({ credits: r.subject.credits, gradePoint: Number(r.gradePoint) })),
    );

    const pdf = await buildPdfBuffer((doc) => {
      drawInstitutionalHeader(
        doc,
        instCfg?.value ?? 'CampusSync University',
        'STATEMENT OF MARKS & GRADE REPORT',
        env.DEMO_MODE,
      );

      doc.font('Helvetica-Bold').fontSize(12).text(exam.title, 42, 120);
      doc.font('Helvetica').fontSize(9.5).fillColor('#667085').text(`Academic Session: ${exam.academicSession.name}`);

      doc.moveDown(0.8);
      doc.fillColor('#182230').fontSize(10);
      doc.text(`Student Name: ${student.user.fullName}`);
      doc.text(`Enrollment No: ${student.enrollmentNumber}`);
      doc.text(`Program: ${student.program.name}  |  Department: ${student.department.name}`);

      doc.moveDown(1);
      let y = doc.y;
      doc.font('Helvetica-Bold').fontSize(9);
      doc.text('Code', 42, y);
      doc.text('Subject', 105, y);
      doc.text('Cr', 305, y);
      doc.text('Marks', 340, y);
      doc.text('Grade', 415, y);
      doc.text('GP', 465, y);
      doc.text('Result', 505, y);
      doc.moveTo(42, y + 13).lineTo(553, y + 13).stroke('#CBD5E1');
      y += 18;

      doc.font('Helvetica').fontSize(9);
      for (const r of items) {
        if (y > 730) {
          doc.addPage();
          y = 50;
        }
        doc.text(r.subject.code, 42, y, { width: 60 });
        doc.text(r.subject.title, 105, y, { width: 195 });
        doc.text(String(r.subject.credits), 305, y);
        doc.text(`${Number(r.marksObtained)} / ${r.maxMarks}`, 340, y);
        doc.text(r.gradeLetter, 415, y);
        doc.text(Number(r.gradePoint).toFixed(1), 465, y);
        doc.text(r.isPass ? 'PASS' : 'FAIL', 505, y);
        y += 22;
      }

      doc.moveDown(1.5);
      doc.font('Helvetica-Bold').fontSize(11).text(`SGPA: ${sgpa !== null ? sgpa.toFixed(2) : 'N/A'}`, 42, y + 12);
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="grade-report-${student.enrollmentNumber}-${examSessionId}.pdf"`,
    );
    res.send(pdf);
  }),
);
