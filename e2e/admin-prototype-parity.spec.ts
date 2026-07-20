import { test, expect } from '@playwright/test';

test.use({ baseURL: process.env['ADMIN_BASE_URL'] ?? 'http://127.0.0.1:5181' });

const ADMIN_ROUTES = [
  {
    name: 'v05-devcenter',
    path: '/devcenter',
    selectors: ['.v05-page-head', '.v05-kpi-wrap', '.v05-panel', '.v05-timeline-item'],
  },
  {
    name: 'v10-observatory',
    path: '/observatory',
    selectors: ['.v10-screen', '.v10-session-table', '.v10-stream', '.v10-card-preview'],
  },
] as const;

test.describe('admin prototype parity skeleton', () => {
  for (const route of ADMIN_ROUTES) {
    test(`${route.name} key selectors exist`, async ({ page }) => {
      await page.goto(route.path);
      for (const sel of route.selectors) {
        await expect(page.locator(sel).first()).toBeVisible();
      }
    });
  }

  test('v05 exposes read-only submission review details', async ({ page }) => {
    await page.goto('/devcenter');
    await page.getByText('查看全部 →').last().click();
    await expect(page.getByText('只读 · 非 v06 审核台')).toBeVisible();
    await expect(page.locator('.v05-check-row').first()).toBeVisible();
  });

  test('v10 exposes traceId and seq fields', async ({ page }) => {
    await page.goto('/observatory');
    await expect(page.locator('.v10-session-table')).toContainText('Trace ID');
    await expect(page.locator('.v10-stream-list')).toContainText('seq');
  });
});
