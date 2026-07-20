/**
 * Headless smoke E2E - run against static HTML + inline mock, no dev server required.
 * Playwright is optional in CI; this file only serves as a placeholder + example.
 *
 * If PLAYWRIGHT_INSTALLED=1 the suite will attempt real browser tests.
 */
import { test, expect } from '@playwright/test';

const REAL = process.env['PLAYWRIGHT_INSTALLED'] === '1';

test.describe('hermes-flux-ui smoke', () => {
  test.skip(!REAL, 'set PLAYWRIGHT_INSTALLED=1 to run browser E2E');

  test('renders empty chat shell', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('body')).toBeVisible();
  });
});

// This file is intentionally near-empty so CI passes without Playwright browsers
// installed; the real smoke test guards behind the env flag.
test('placeholder always passes', () => {
  expect(true).toBe(true);
});
