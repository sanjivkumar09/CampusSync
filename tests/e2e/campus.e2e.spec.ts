import { expect, test } from '@playwright/test';

const DEMO_PASS = process.env.DEMO_SEED_PASSWORD ?? 'CampusDemo123!';

async function loginViaUi(page: import('@playwright/test').Page, email: string, password = DEMO_PASS) {
  await page.goto('/login');
  await page.getByLabel('Institutional Email').fill(email);
  await page.getByRole('textbox', { name: 'Password' }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

async function signOutViaUi(page: import('@playwright/test').Page, isMobile: boolean) {
  if (isMobile) {
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
  }
  await page.getByRole('button', { name: /Sign out/ }).click();
  await expect(page).toHaveURL(/\/login/);
}

test.describe('CampusSync End-to-End Workflows', () => {
  test('student authentication, dashboard, attendance, exam centre, results, PDF downloads, and refresh persistence', async ({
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

    // Examination Centre & Admit Card PDF verification
    await page.goto('/student/examinations');
    await expect(page.getByRole('heading', { name: 'Examination Centre' })).toBeVisible();
    await page.getByRole('button', { name: /Admit Cards/ }).click();
    await expect(page.getByText(/AC-2026-0001/)).toBeVisible();

    const admitPdfResp = await page.request.get('/api/v1/examinations/admit-cards/1/pdf');
    expect(admitPdfResp.status()).toBe(200);
    expect(admitPdfResp.headers()['content-type']).toContain('application/pdf');

    // Published Results & Grade Report PDF verification
    await page.goto('/student/results');
    await expect(page.getByRole('heading', { name: /Academic Results/ })).toBeVisible();
    await expect(page.getByText('Cumulative CGPA:')).toBeVisible();

    const gradePdfResp = await page.request.get('/api/v1/results/report/1/pdf');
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

    const startTime = isMobile ? '16:15' : '15:00';
    const endTime = isMobile ? '17:15' : '16:00';
    const topicText = isMobile ? 'E2E Mobile Lecture' : 'E2E Desktop Lecture';

    await page.getByLabel('Session Date').fill('2026-12-03');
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

    // Sign out and switch to student to verify no stale cache and updated attendance visibility
    await signOutViaUi(page, isMobile);
    await loginViaUi(page, 'student@demo.test');
    await expect(page).toHaveURL(/\/student\/overview/);
    await page.goto('/student/attendance');
    await expect(page.getByText(topicText)).toBeVisible();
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
