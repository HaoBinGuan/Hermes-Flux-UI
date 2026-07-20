import { test, expect } from '@playwright/test';
import { VISUAL_PARITY_ROUTES, compareRouteScreenshot } from './visual-parity.js';

test.describe('prototype visual parity', () => {
  for (const route of VISUAL_PARITY_ROUTES) {
    test(`${route.name} matches prototype screenshot`, async ({ page, browser }) => {
      const result = await compareRouteScreenshot({ route, page, browser });
      expect(result.score, result.message).toBeGreaterThanOrEqual(route.minScore);
    });
  }
});
