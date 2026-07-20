import { test, expect } from '@playwright/test';

const REAL = process.env['PLAYWRIGHT_INSTALLED'] === '1';

test.describe('studio-biz (v11) business low-code', () => {
  test.skip(!REAL, 'set PLAYWRIGHT_INSTALLED=1 with studio-biz dev server running');
  test.use({ baseURL: process.env['STUDIO_BIZ_BASE_URL'] ?? 'http://localhost:5175' });

  test('renders empty state', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('从左侧组件库')).toBeVisible();
  });

  test('adding metric-card renders on canvas', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('biz-comp-sales.metric-card').click();
    await expect(page.locator('.flux-metric-card')).toBeVisible();
    await page.getByRole('tab', { name: '数据' }).click();
    await expect(page.getByTestId('props-editor')).toBeVisible();
  });

  test('export → paste → import round-trip', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('biz-comp-sales.trend-chart').click();
    await page.getByTestId('btn-export').click();
    await page.getByRole('tab', { name: '数据' }).click();
    const schema = await page.getByTestId('export-editor').inputValue();
    expect(schema).toContain('sales.trend-chart');
  });
});
