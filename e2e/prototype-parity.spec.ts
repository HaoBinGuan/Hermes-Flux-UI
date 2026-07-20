import { test, expect } from '@playwright/test';

/**
 * Visual regression skeleton — compare app routes against prototype HTML selectors.
 * Full screenshot diff (SSIM ≥ 0.92) to be enabled when flux-ui-web dev server is wired in CI.
 */
const PROTOTYPE_ROUTES = [
  { name: 'v01-landing', path: '/', selectors: ['.hf-hero', '.hero-mock', '.domain-grid'] },
  { name: 'v04-marketplace', path: '/marketplace', selectors: ['.mp-hero', '.mp-grid', '.feat-row'] },
  {
    name: 'v07-component-detail',
    path: '/components/sales.metric-card',
    selectors: ['.cd-header', '.cd-play', '[data-flux-stream]', '.flux-metric-card', '.manifest-panel'],
  },
  { name: 'v08-plugin', path: '/plugins/sales-insight-plugin', selectors: ['.pl-hero', '.contents-list'] },
  { name: 'v09-docs', path: '/docs', selectors: ['.docs-layout', '.doc'] },
] as const;

test.describe('prototype parity skeleton', () => {
  for (const route of PROTOTYPE_ROUTES) {
    test(`${route.name} key selectors exist`, async ({ page }) => {
      await page.goto(route.path);
      for (const sel of route.selectors) {
        await expect(page.locator(sel).first()).toBeVisible();
      }
    });
  }
});
