import { test, expect } from '@playwright/test';

const REAL = process.env['PLAYWRIGHT_INSTALLED'] === '1';

test.describe('studio (v03) developer edition', () => {
  test.skip(!REAL, 'set PLAYWRIGHT_INSTALLED=1 with studio dev server running');
  test.use({ baseURL: process.env['STUDIO_BASE_URL'] ?? 'http://localhost:5174' });

  test('renders brand + component library + canvas', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('FluxUI Studio', { exact: false })).toBeVisible();
    await expect(page.getByTestId('component-library')).toBeVisible();
    await expect(page.getByTestId('canvas')).toBeVisible();
  });

  test('clicking a component adds a card and logs event', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('comp-sales.metric-card').click();
    await expect(page.locator('.flux-metric-card')).toBeVisible();
    await page.getByRole('tab', { name: '事件' }).click();
    await expect(page.getByTestId('event-log')).toContainText('ui.start');
  });

  test('inspector shows JSON snapshot after refresh', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('comp-sales.trend-chart').click();
    await page.getByTestId('btn-refresh').click();
    await page.getByRole('tab', { name: '布局' }).click();
    const treeJson = page.getByTestId('tree-json');
    await expect(treeJson).toHaveValue(/sales\.trend-chart/);
  });
});
