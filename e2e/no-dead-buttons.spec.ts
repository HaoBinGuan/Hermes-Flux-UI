/**
 * Phase 0+1 · Guard against dead buttons across the three primary surfaces.
 *
 * "Dead" means: a `<button>` (or `role="button"`) that has neither a React
 * onClick prop (surfaced via a bound listener) nor a form submit affiliation
 * that would produce behavior. We approximate this in the browser by:
 *
 *   1. Loading each page and enumerating every visible `<button>`.
 *   2. Excluding well-known "aesthetic only" markers (`aria-disabled="true"`,
 *      `disabled`, `data-noop="1"`).
 *   3. Checking each button carries a listener OR is `type="submit"` inside a
 *      form OR has an href-equivalent action (data-testid used by tests).
 *
 * The React runtime attaches synthetic listeners at the document root, so the
 * element itself won't expose an onclick attribute. We use event delegation
 * marker: React 18 sets an internal `__reactProps$…` key on the DOM node
 * whose value.onClick will be a function when a handler is registered.
 */
import { test, expect } from '@playwright/test';

const REAL = process.env['PLAYWRIGHT_INSTALLED'] === '1';

interface Surface {
  name: string;
  url: string;
  ready: string; // css selector that must be visible before crawling
}

const SURFACES: Surface[] = [
  {
    name: 'chat-demo',
    url: process.env['CHAT_BASE_URL'] ?? 'http://127.0.0.1:5173',
    ready: '[data-testid="chat-input"]',
  },
  {
    name: 'studio',
    url: process.env['STUDIO_BASE_URL'] ?? 'http://127.0.0.1:5174',
    ready: '[data-testid="component-library"]',
  },
  {
    name: 'studio-biz',
    url: process.env['STUDIO_BIZ_BASE_URL'] ?? 'http://127.0.0.1:5175',
    ready: 'body',
  },
];

test.describe('no dead buttons', () => {
  test.skip(!REAL, 'set PLAYWRIGHT_INSTALLED=1 with all apps running');

  for (const surface of SURFACES) {
    test(`${surface.name} · every visible button has a handler`, async ({ page }) => {
      await page.goto(surface.url);
      await expect(page.locator(surface.ready).first()).toBeVisible({ timeout: 10_000 });

      const dead = await page.evaluate(() => {
        const problems: Array<{ text: string; testId: string | null }> = [];
        const buttons = Array.from(document.querySelectorAll('button, [role="button"]'));
        for (const el of buttons) {
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue; // invisible
          if ((el as HTMLButtonElement).disabled) continue;
          if (el.getAttribute('aria-disabled') === 'true') continue;
          if (el.getAttribute('data-noop') === '1') continue;

          // submit buttons inside forms count as "handled".
          if ((el as HTMLButtonElement).type === 'submit' && el.closest('form')) continue;

          // Native onclick attr? Handler.
          if ((el as HTMLElement).onclick) continue;

          // React 18 exposes props on internal keys prefixed with __reactProps$
          const keys = Object.keys(el);
          const propsKey = keys.find((k) => k.startsWith('__reactProps$'));
          if (propsKey) {
            const props = (el as unknown as Record<string, unknown>)[propsKey] as
              | Record<string, unknown>
              | undefined;
            if (props && typeof props.onClick === 'function') continue;
            if (props && typeof props.onPointerDown === 'function') continue;
            if (props && typeof props.onMouseDown === 'function') continue;
          }

          problems.push({
            text: (el.textContent ?? '').trim().slice(0, 40),
            testId: el.getAttribute('data-testid'),
          });
        }
        return problems;
      });

      if (dead.length) {
        // Fail with a helpful summary.
        console.error(`[${surface.name}] dead buttons:`, dead);
      }
      expect(dead, `dead buttons detected on ${surface.name}`).toEqual([]);
    });
  }
});
