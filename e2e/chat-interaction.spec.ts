/**
 * Phase 0+1 · Real end-to-end for the chat-demo ↔ agent-gateway ↔ Hermes-mock
 * pipeline.
 *
 * Preconditions:
 *   - `services/agent-gateway` running on :8787 with HERMES_API_KEY unset
 *     (so MockHermesClient is active) or `HERMES_CLIENT=mock`.
 *   - `apps/chat-demo` on :5173.
 *
 * Flow under test:
 *   1. User types "给我看本周销售数据" → MockHermesClient calls flux_ui.render
 *      with 3 metric cards + 1 trend chart.
 *   2. User clicks "查看明细" on a metric card → chat-demo emits
 *      `client.agent-event` (kind=drilldown) — visible in the stream log with
 *      testid `outbound-drilldown`.
 *   3. PromptRouter synthesizes a user turn from the drilldown; mock replies
 *      with a sales.order-list.
 *
 * Guarded by PLAYWRIGHT_INSTALLED=1 so the suite skips on Playwright-less CI.
 */
import { test, expect } from '@playwright/test';

const REAL = process.env['PLAYWRIGHT_INSTALLED'] === '1';

test.describe('chat-demo · Hermes-mock full pipeline', () => {
  test.skip(!REAL, 'set PLAYWRIGHT_INSTALLED=1 with gateway + chat-demo running');

  test('prompt renders 3 metric cards + trend chart, drilldown surfaces order list', async ({
    page,
  }) => {
    await page.goto('/');

    // Wait for chat surface + WS connect.
    await expect(page.locator('[data-testid="chat-input"]').first()).toBeVisible({
      timeout: 10_000,
    });

    // 1) Prompt → dashboard.
    await page.locator('[data-testid="chat-input"]').first().fill('给我看本周销售数据');
    await page.locator('[data-testid="chat-send"]').first().click();

    const metrics = page.locator('.flux-metric-card');
    await expect(metrics.first()).toBeVisible({ timeout: 15_000 });
    await expect(metrics).toHaveCount(3, { timeout: 15_000 });
    await expect(page.locator('.flux-trend-chart').first()).toBeVisible({ timeout: 15_000 });

    // 2) Click "查看明细" on the first metric card.
    const drilldownBtn = page.locator('[data-testid^="card-drilldown-"]').first();
    await expect(drilldownBtn).toBeVisible();
    await drilldownBtn.click();

    // 3) Outbound event lands in the stream log.
    await expect(page.locator('[data-testid="outbound-drilldown"]').first()).toBeVisible({
      timeout: 10_000,
    });

    // 4) Follow-up order list from the mock's drilldown branch.
    await expect(page.locator('.flux-order-list').first()).toBeVisible({ timeout: 15_000 });
  });
});
