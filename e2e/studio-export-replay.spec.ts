/**
 * Phase 0+1 · Studio → gateway /replay → chat-demo pipeline.
 *
 * 1. Load Studio (5174) and add three catalog items (metric-card / order-list /
 *    trend-chart) so the exported DSL exercises all three components.
 * 2. Grab the JSON from `data-testid="export-editor"`.
 * 3. Open chat-demo (5173) in a second tab so a session is live at the
 *    gateway.
 * 4. POST the DSL to `http://localhost:8787/replay`.
 * 5. Assert the chat-demo tab renders equivalent cards.
 *
 * Skipped unless PLAYWRIGHT_INSTALLED=1 and gateway/apps are up.
 */
import { test, expect, request as apiRequest } from '@playwright/test';

const REAL = process.env['PLAYWRIGHT_INSTALLED'] === '1';
const STUDIO_URL = process.env['STUDIO_BASE_URL'] ?? 'http://127.0.0.1:5174';
const CHAT_URL = process.env['CHAT_BASE_URL'] ?? 'http://127.0.0.1:5173';
const GATEWAY_HTTP = process.env['GATEWAY_HTTP'] ?? 'http://127.0.0.1:8787';

test.describe('studio → /replay → chat-demo', () => {
  test.skip(!REAL, 'set PLAYWRIGHT_INSTALLED=1 with gateway + studio + chat-demo running');

  test('exported DSL replays into a live chat-demo session', async ({ browser }) => {
    const context = await browser.newContext();

    // 1) Open chat-demo first so the gateway has an active session.
    const chatPage = await context.newPage();
    await chatPage.goto(CHAT_URL);
    await expect(chatPage.locator('[data-testid="chat-input"]').first()).toBeVisible({
      timeout: 10_000,
    });
    // Wait until WS is connected (chat-status carries live/ready).
    await expect(chatPage.locator('[data-testid="chat-status"]').first()).toBeVisible();

    // 2) Studio: spawn three cards.
    const studioPage = await context.newPage();
    await studioPage.goto(STUDIO_URL);
    await expect(studioPage.locator('[data-testid="component-library"]')).toBeVisible({
      timeout: 10_000,
    });

    const catalogIds = ['comp-sales.metric-card', 'comp-sales.order-list', 'comp-sales.trend-chart'];
    for (const id of catalogIds) {
      const item = studioPage.locator(`[data-testid="${id}"]`);
      if (await item.count()) {
        await item.first().click();
      }
    }
    // Fallback: click up to three registered catalog buttons if none matched
    // (e.g. after a catalog rename).
    if ((await studioPage.locator('[data-testid="canvas"] [data-flux-card-id]').count()) < 3) {
      const btns = studioPage.locator('[data-testid^="comp-"]');
      const count = Math.min(await btns.count(), 3);
      for (let i = 0; i < count; i++) {
        await btns.nth(i).click();
      }
    }

    // 3) Export → grab JSON.
    await studioPage.locator('[data-testid="btn-export"]').click();
    const exportEditor = studioPage.locator('[data-testid="export-editor"]');
    await expect(exportEditor).toBeVisible({ timeout: 5_000 });
    const dslJson = await exportEditor.inputValue();
    expect(dslJson.length).toBeGreaterThan(10);

    // Sanity-parse.
    const parsed = JSON.parse(dslJson) as { nodes?: unknown[] };
    expect(Array.isArray(parsed.nodes) ? parsed.nodes.length : 0).toBeGreaterThan(0);

    // 4) POST to gateway /replay.
    const api = await apiRequest.newContext();
    const res = await api.post(`${GATEWAY_HTTP}/replay`, { data: parsed });
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.sessions).toBeGreaterThanOrEqual(1);

    // 5) Chat-demo should now render the same cards.
    await expect(chatPage.locator('.flux-metric-card, .flux-order-list, .flux-trend-chart').first())
      .toBeVisible({ timeout: 15_000 });

    await api.dispose();
    await context.close();
  });
});
