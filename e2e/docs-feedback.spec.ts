import { test, expect } from '@playwright/test';

/**
 * flux-ui-web · docs page feedback control.
 *
 * Previously the "有帮助" button only rewrote its own label — a dead-ish
 * interaction with no persisted state. It is now a real 👍 / 👎 vote with
 * aggregate counters that persist to localStorage and toggle on re-click.
 * This spec exercises: cast up (count +1, active), switch to down (up -1,
 * down +1), toggle down off, and persistence across reload.
 */
test.describe('docs feedback vote', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/docs');
    await page.evaluate(() => window.localStorage.removeItem('flux-docs-feedback'));
    await page.reload();
    await expect(page.getByTestId('doc-feedback')).toBeVisible();
  });

  test('vote up increments and highlights, switching moves the count', async ({ page }) => {
    const up = page.getByTestId('doc-feedback-up');
    const down = page.getByTestId('doc-feedback-down');
    const upCount = page.getByTestId('doc-feedback-up-count');
    const downCount = page.getByTestId('doc-feedback-down-count');

    const baseUp = Number(await upCount.textContent());
    const baseDown = Number(await downCount.textContent());

    await up.click();
    await expect(upCount).toHaveText(String(baseUp + 1));
    await expect(up).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('doc-feedback-thanks')).toBeVisible();

    await down.click();
    await expect(upCount).toHaveText(String(baseUp));
    await expect(downCount).toHaveText(String(baseDown + 1));
    await expect(down).toHaveAttribute('aria-pressed', 'true');
    await expect(up).toHaveAttribute('aria-pressed', 'false');

    await down.click();
    await expect(downCount).toHaveText(String(baseDown));
    await expect(down).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('doc-feedback-thanks')).toHaveCount(0);
  });

  test('vote persists across reload', async ({ page }) => {
    const up = page.getByTestId('doc-feedback-up');
    const upCount = page.getByTestId('doc-feedback-up-count');
    const baseUp = Number(await upCount.textContent());

    await up.click();
    await expect(upCount).toHaveText(String(baseUp + 1));

    await page.reload();
    await expect(page.getByTestId('doc-feedback-up-count')).toHaveText(String(baseUp + 1));
    await expect(page.getByTestId('doc-feedback-up')).toHaveAttribute('aria-pressed', 'true');
  });
});
