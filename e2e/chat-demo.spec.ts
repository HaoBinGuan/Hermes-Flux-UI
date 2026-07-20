/**
 * Real E2E: boots the agent-gateway + chat-demo dev server via Playwright's
 * webServer config, then drives the browser to verify:
 *   1. Chat shell loads
 *   2. Sending a message spawns real agent stream
 *   3. Cards render in DOM (metric-card / order-list / trend-chart)
 *
 * Guarded by PLAYWRIGHT_INSTALLED=1 so `pnpm -r test` still passes without browsers.
 */
import { test, expect } from '@playwright/test';

const REAL = process.env['PLAYWRIGHT_INSTALLED'] === '1';

test.describe('chat-demo end-to-end', () => {
  test.skip(!REAL, 'set PLAYWRIGHT_INSTALLED=1 with dev servers running');

  test('renders the chat shell', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('body')).toBeVisible();
    // chat-demo has a message input and a send button (see App.tsx)
    const input = page.locator('[data-testid="chat-input"], input, textarea').first();
    await expect(input).toBeVisible({ timeout: 10_000 });
  });

  test('sending a prompt streams cards from the gateway', async ({ page }) => {
    await page.goto('/');

    const input = page.locator('[data-testid="chat-input"], input, textarea').first();
    await input.fill('给我看销售看板');

    const sendBtn = page
      .locator('[data-testid="chat-send"], button:has-text("发送"), button[type="submit"]')
      .first();
    await sendBtn.click();

    // Wait up to 15 s for a sales metric card to appear (from demo-agent).
    await expect(page.locator('.flux-metric-card').first()).toBeVisible({ timeout: 15_000 });
  });

  test('streams multiple cards and a trend chart', async ({ page }) => {
    await page.goto('/');
    const input = page.locator('[data-testid="chat-input"], input, textarea').first();
    await input.fill('生成完整报表');
    const sendBtn = page
      .locator('[data-testid="chat-send"], button:has-text("发送"), button[type="submit"]')
      .first();
    await sendBtn.click();

    await expect(page.locator('.flux-metric-card').first()).toBeVisible({ timeout: 15_000 });
    // trend chart is the last thing the demo agent emits
    await expect(page.locator('.flux-trend-chart').first()).toBeVisible({ timeout: 15_000 });
  });
});
