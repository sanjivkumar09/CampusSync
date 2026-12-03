import { expect, test } from '@playwright/test';

test.describe('CampusSync Enterprise ERP End-to-End', () => {
  test('student login, overview, attendance, examination centre, and refresh persistence', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign in to CampusSync' })).toBeVisible();

    await page.getByLabel('Institutional Email').fill('student@demo.test');
    await page.getByLabel('Password').fill(process.env.DEMO_SEED_PASSWORD ?? 'CampusDemo123!');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/student\/overview/);
    await expect(page.getByRole('heading', { name: 'Academic Overview' })).toBeVisible();

    // Direct route & browser refresh persistence
    await page.goto('/student/attendance');
    await expect(page.getByRole('heading', { name: 'Attendance Register' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Attendance Register' })).toBeVisible();

    await page.goto('/student/examinations');
    await expect(page.getByRole('heading', { name: 'Examination Centre' })).toBeVisible();
  });

  test('faculty login and batch classroom attendance workflow', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Institutional Email').fill('faculty@demo.test');
    await page.getByLabel('Password').fill(process.env.DEMO_SEED_PASSWORD ?? 'CampusDemo123!');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/faculty\/overview/);
    await page.goto('/faculty/attendance');
    await expect(page.getByRole('heading', { name: 'Classroom Attendance Management' })).toBeVisible();
  });

  test('admin login and mobile navigation drawer check', async ({ page, viewport }) => {
    await page.goto('/login');
    await page.getByLabel('Institutional Email').fill('admin@demo.test');
    await page.getByLabel('Password').fill(process.env.DEMO_SEED_PASSWORD ?? 'CampusDemo123!');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/admin\/overview/);

    if (viewport && viewport.width < 768) {
      await page.getByRole('button', { name: 'Open navigation menu' }).click();
      await expect(page.getByRole('link', { name: 'Students' })).toBeVisible();
      await page.getByRole('link', { name: 'Students' }).click();
      await expect(page).toHaveURL(/\/admin\/students/);
    } else {
      await page.getByRole('link', { name: 'Students' }).click();
      await expect(page).toHaveURL(/\/admin\/students/);
    }
  });
});
