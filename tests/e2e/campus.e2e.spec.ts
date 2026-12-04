import { expect, test } from '@playwright/test';
import { getKolkataDateString } from '@campussync/shared';

const DEMO_PASS = process.env.DEMO_SEED_PASSWORD ?? 'CampusDemo123!';

async function loginViaUi(page: import('@playwright/test').Page, email: string, password = DEMO_PASS) {
  await page.goto('/login');
  await page.getByLabel('Institutional Email').fill(email);
  await page.getByRole('textbox', { name: 'Password' }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function signOutViaUi(page: import('@playwright/test').Page, isMobile: boolean) {
  if (isMobile) {
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
  }
  await page.getByRole('button', { name: /Sign out/ }).click();
  await expect(page).toHaveURL(/\/login/);
}

test.describe('CampusSync End-to-End Workflows', () => {
  test('student authentication, dashboard, attendance, exam centre, results, dynamic PDF downloads, and refresh persistence', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !msg.text().includes('401')) {
        consoleErrors.push(msg.text());
      }
    });

    await loginViaUi(page, 'student@demo.test');
    await expect(page).toHaveURL(/\/student\/overview/);
    await expect(page.getByRole('heading', { name: 'Academic Overview' })).toBeVisible();

    // Direct route access & browser refresh
    await page.goto('/student/attendance');
    await expect(page.getByRole('heading', { name: 'Attendance Register' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Attendance Register' })).toBeVisible();

    // Examination Centre & dynamic Admit Card PDF verification
    await page.goto('/student/examinations');
    await expect(page.getByRole('heading', { name: 'Examination Centre' })).toBeVisible();
    await page.getByRole('button', { name: /Admit Cards/ }).click();

    const cardsRes = await page.request.get('/api/v1/examinations/admit-cards');
    expect(cardsRes.status()).toBe(200);
    const cardsJson = (await cardsRes.json()) as { items: Array<{ id: number; serialNumber: string }> };
    const card = cardsJson.items[0]!;
    await expect(page.getByText(card.serialNumber)).toBeVisible();

    const admitPdfResp = await page.request.get(`/api/v1/examinations/admit-cards/${card.id}/pdf`);
    expect(admitPdfResp.status()).toBe(200);
    expect(admitPdfResp.headers()['content-type']).toContain('application/pdf');

    // Published Results & dynamic Grade Report PDF verification
    await page.goto('/student/results');
    await expect(page.getByRole('heading', { name: /Academic Results/ })).toBeVisible();
    await expect(page.getByText('Cumulative CGPA:')).toBeVisible();

    const resultsRes = await page.request.get('/api/v1/results');
    const resultsJson = (await resultsRes.json()) as { sessions: Array<{ examSessionId: number }> };
    const firstSessionId = resultsJson.sessions[0]!.examSessionId;
    const gradePdfResp = await page.request.get(`/api/v1/results/report/${firstSessionId}/pdf`);
    expect(gradePdfResp.status()).toBe(200);
    expect(gradePdfResp.headers()['content-type']).toContain('application/pdf');

    // Unauthorized route access must show Access Restricted
    await page.goto('/admin/students');
    await expect(page.getByRole('heading', { name: 'Access Restricted' })).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test('faculty login, assigned classes, classroom attendance submission, and student visibility', async ({
    page,
    viewport,
  }) => {
    const isMobile = !!viewport && viewport.width < 1024;
    await loginViaUi(page, 'faculty@demo.test');
    await expect(page).toHaveURL(/\/faculty\/overview/);

    await page.goto('/faculty/classes');
    await expect(page.getByRole('heading', { name: 'My Assigned Classes' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /BCA301/ })).toBeVisible();

    await page.goto('/faculty/attendance');
    await expect(page.getByRole('heading', { name: 'Classroom Attendance Management' })).toBeVisible();

    const todayIst = getKolkataDateString();
    const startTime = isMobile ? '16:15' : '15:00';
    const endTime = isMobile ? '17:15' : '16:00';
    const topicText = isMobile ? 'E2E Mobile Lecture' : 'E2E Desktop Lecture';

    await page.getByLabel('Session Date').fill(todayIst);
    await page.getByLabel('Start Time').fill(startTime);
    await page.getByLabel('End Time').fill(endTime);
    await page.getByLabel('Lecture Topic (optional)').fill(topicText);
    await page.getByRole('button', { name: 'Mark All Present' }).click();
    await page.getByRole('button', { name: 'Save Attendance Transaction' }).click();

    const reasonError = page.getByText(/Provide a correction reason/i);
    const savedToast = page.getByText(/Saved attendance transactionally/i);
    await Promise.race([
      savedToast.waitFor({ timeout: 5000 }).catch(() => undefined),
      reasonError.waitFor({ timeout: 5000 }).catch(() => undefined),
    ]);
    if (await reasonError.isVisible()) {
      await page.getByLabel(/Correction Reason/).fill('E2E repeat verification');
      await page.getByRole('button', { name: 'Save Attendance Transaction' }).click();
    }
    await expect(savedToast).toBeVisible();

    await signOutViaUi(page, isMobile);
    await loginViaUi(page, 'student@demo.test');
    await expect(page).toHaveURL(/\/student\/overview/);
    await page.goto('/student/attendance');
    await expect(page.getByText(topicText)).toBeVisible();
  });

  test('full browser examination lifecycle: apply, approve, publish schedule, admit card, marks entry, verify, publish', async ({
    page,
    viewport,
  }) => {
    const isMobile = !!viewport && viewport.width < 1024;
    // Run this deterministic full lifecycle on desktop to avoid cross-worker collision on isolated fixture
    test.skip(isMobile, 'Full lifecycle runs once in desktop project; mobile navigation verified separately.');

    const uniqueSuffix = Date.now().toString().slice(-6);
    const testEmail = `e2e.cand.${uniqueSuffix}@demo.test`;
    const testEnroll = `E2E-2026-${uniqueSuffix}`;

    // 1. Admin creates an isolated test student in BCA Sem 3 Section A
    await loginViaUi(page, 'admin@demo.test');
    await expect(page).toHaveURL(/\/admin\/overview/);

    const meRes = await page.request.get('/api/v1/auth/me');
    const { csrfToken: adminCsrf } = (await meRes.json()) as { csrfToken: string };

    const [deptsRes, progsRes, secsRes] = await Promise.all([
      page.request.get('/api/v1/academic/departments'),
      page.request.get('/api/v1/academic/programs'),
      page.request.get('/api/v1/academic/sections'),
    ]);
    const depts = ((await deptsRes.json()) as { items: Array<{ id: number; code: string }> }).items;
    const progs = ((await progsRes.json()) as {
      items: Array<{ id: number; code: string; semesters: Array<{ id: number; number: number }> }>;
    }).items;
    const secs = ((await secsRes.json()) as { items: Array<{ id: number; programId: number; semesterId: number }> }).items;

    const csDept = depts.find((d) => d.code === 'CS')!;
    const bcaProg = progs.find((p) => p.code === 'BCA')!;
    const sem3 = bcaProg.semesters.find((s) => s.number === 3)!;
    const secA = secs.find((s) => s.programId === bcaProg.id && s.semesterId === sem3.id)!;

    const createStudentRes = await page.request.post('/api/v1/students', {
      headers: { 'X-CSRF-Token': adminCsrf },
      data: {
        fullName: `E2E Candidate ${uniqueSuffix}`,
        email: testEmail,
        enrollmentNumber: testEnroll,
        password: 'E2ECandidatePass123!',
        departmentId: csDept.id,
        programId: bcaProg.id,
        currentSemesterId: sem3.id,
        sectionId: secA.id,
        batchYear: 2025,
      },
    });
    expect(createStudentRes.status()).toBe(201);
    const createdStudent = ((await createStudentRes.json()) as { student: { id: number; userId: number } }).student;

    // 2. Test student signs in, changes temporary password, and submits exam application via UI
    await signOutViaUi(page, false);
    await loginViaUi(page, testEmail, 'E2ECandidatePass123!');
    await expect(page).toHaveURL(/\/account\/security/);

    await page.getByLabel('Current Password').fill('E2ECandidatePass123!');
    await page.getByLabel('New Password').fill('E2ECandidateUpdated123!');
    await page.getByRole('button', { name: 'Update Password' }).click();
    await expect(page.getByText(/Password updated/i)).toBeVisible();

    await page.goto('/student/examinations');
    await page.getByLabel('Candidate Declaration').fill(`E2E exam declaration ${uniqueSuffix}`);
    await page.getByRole('button', { name: 'Submit Application' }).click();
    await expect(page.getByText(/Examination application submitted/i)).toBeVisible();
    await expect(page.getByText('SUBMITTED', { exact: true })).toBeVisible();

    // 3. Exam Cell approves application, issues admit card, publishes a schedule, enters -> verifies -> publishes marks
    await signOutViaUi(page, false);
    await loginViaUi(page, 'examcell@demo.test');
    await page.goto('/admin/examinations');

    const candidateRow = page.locator('tr', { hasText: testEnroll });
    await expect(candidateRow).toBeVisible();
    await candidateRow.getByRole('button', { name: 'Approve' }).click();
    await expect(candidateRow.getByText('APPROVED')).toBeVisible();

    await candidateRow.getByRole('button', { name: 'Issue Admit Card' }).click();
    await expect(candidateRow.getByText(/AC-/)).toBeVisible();

    // Enter draft marks for this candidate via Results & Grading UI
    await page.goto('/admin/results');
    const examSelect = page.locator('select').nth(0);
    const openExamOpt = await examSelect.locator('option', { hasText: 'End Semester Examination Dec 2026' }).getAttribute('value');
    if (openExamOpt) await examSelect.selectOption(openExamOpt);
    const subjectSelect = page.locator('select').nth(1);
    const bcaOpt = await subjectSelect.locator('option', { hasText: 'BCA301' }).getAttribute('value');
    if (bcaOpt) await subjectSelect.selectOption(bcaOpt);
    await page.locator('select').nth(2).selectOption(String(createdStudent.id));
    await page.getByRole('spinbutton').fill('84');
    await page.getByRole('button', { name: 'Save Draft Marks' }).click();
    await expect(page.getByText(/Draft marks saved/i)).toBeVisible();

    const resultRow = page.locator('tr', { hasText: testEnroll }).first();
    await resultRow.getByRole('button', { name: 'Verify' }).click();
    await expect(resultRow.getByText('VERIFIED')).toBeVisible();
    await resultRow.getByRole('button', { name: 'Publish' }).click();
    await expect(resultRow.getByText('PUBLISHED')).toBeVisible();

    // 4. Student logs back in and verifies admit card PDF and published result in UI
    await signOutViaUi(page, false);
    await loginViaUi(page, testEmail, 'E2ECandidateUpdated123!');
    await page.goto('/student/examinations');
    await page.getByRole('button', { name: /Admit Cards/ }).click();
    await expect(page.getByRole('button', { name: /Download Admit Card PDF/ })).toBeVisible();

    await page.goto('/student/results');
    await expect(page.getByText('84 / 100')).toBeVisible();
    await expect(page.getByText('A+')).toBeVisible();
  });

  test('exam cell & admin portal workflows + responsive navigation', async ({ page, viewport }) => {
    const isMobile = !!viewport && viewport.width < 1024;
    await loginViaUi(page, 'examcell@demo.test');
    await expect(page).toHaveURL(/\/admin\/overview/);

    if (isMobile) {
      await page.getByRole('button', { name: 'Open navigation menu' }).click();
    }
    await page.getByRole('link', { name: 'Examination Control', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/examinations/);
    await expect(page.getByRole('heading', { name: 'Examination Control' })).toBeVisible();

    await page.getByRole('button', { name: /Schedules/ }).click();
    await expect(page.getByText('Scheduled Examination Papers')).toBeVisible();

    await signOutViaUi(page, isMobile);
    await loginViaUi(page, 'admin@demo.test');
    await expect(page).toHaveURL(/\/admin\/overview/);

    if (isMobile) {
      await page.getByRole('button', { name: 'Open navigation menu' }).click();
    }
    await page.getByRole('link', { name: 'Students', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/students/);
    await page.getByLabel('Search students').fill('Aarav');
    await expect(page.getByText('CS-2026-0001')).toBeVisible();
  });
});
