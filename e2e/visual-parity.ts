import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROTOTYPE_ROOT = path.join(ROOT, 'plan/hermes-flux-ui-prototypes');
const OUT_DIR = path.join(ROOT, 'test-results/visual-parity');

export interface VisualParityRoute {
  name: string;
  prototype: string;
  appPath: string;
  baseURL: string;
  minScore: number;
  width?: number;
  height?: number;
  prepareApp?: (page: Page) => Promise<void>;
}

const env = (key: string, fallback: string): string => process.env[key] ?? fallback;

export const VISUAL_PARITY_ROUTES: VisualParityRoute[] = [
  {
    name: 'v01-landing',
    prototype: 'v01-landing.html',
    appPath: '/',
    baseURL: env('WEB_BASE_URL', 'http://127.0.0.1:5180'),
    minScore: 0.72,
  },
  {
    name: 'v02-chat',
    prototype: 'v02-chat.html',
    appPath: '/',
    baseURL: env('CHAT_BASE_URL', 'http://127.0.0.1:5173'),
    minScore: 0.72,
    prepareApp: async (page) => {
      await page.getByTestId('chat-input').fill('帮我看看华东大区这个月的销售情况，重点讲下同比。');
      await page.getByTestId('chat-send').click();
      await page.locator('.flux-metric-card').first().waitFor({ timeout: 15_000 });
    },
  },
  {
    name: 'v03-studio',
    prototype: 'v03-studio.html',
    appPath: '/',
    baseURL: env('STUDIO_BASE_URL', 'http://127.0.0.1:5174'),
    minScore: 0.72,
    prepareApp: async (page) => {
      await page.getByTestId('comp-sales.metric-card').click();
      await page.getByTestId('comp-sales.metric-card').click();
      await page.getByTestId('comp-sales.metric-card').click();
      await page.getByTestId('comp-sales.trend-chart').click();
      await page.getByTestId('comp-sales.order-list').click();
      await page.locator('.flux-trend-chart').first().waitFor({ timeout: 5_000 });
      await page.locator('.block').first().click();
    },
  },
  {
    name: 'v04-marketplace',
    prototype: 'v04-marketplace.html',
    appPath: '/marketplace',
    baseURL: env('WEB_BASE_URL', 'http://127.0.0.1:5180'),
    minScore: 0.72,
  },
  {
    name: 'v05-devcenter',
    prototype: 'v05-devcenter.html',
    appPath: '/devcenter',
    baseURL: env('ADMIN_BASE_URL', 'http://127.0.0.1:5181'),
    minScore: 0.72,
  },
  {
    name: 'v07-component-detail',
    prototype: 'v07-component-detail.html',
    appPath: '/components/sales.metric-card',
    baseURL: env('WEB_BASE_URL', 'http://127.0.0.1:5180'),
    minScore: 0.72,
  },
  {
    name: 'v08-plugin',
    prototype: 'v08-plugin.html',
    appPath: '/plugins/sales-insight-plugin',
    baseURL: env('WEB_BASE_URL', 'http://127.0.0.1:5180'),
    minScore: 0.72,
  },
  {
    name: 'v09-docs',
    prototype: 'v09-docs.html',
    appPath: '/docs',
    baseURL: env('WEB_BASE_URL', 'http://127.0.0.1:5180'),
    minScore: 0.72,
  },
  {
    name: 'v10-observatory',
    prototype: 'v10-observatory.html',
    appPath: '/observatory',
    baseURL: env('ADMIN_BASE_URL', 'http://127.0.0.1:5181'),
    minScore: 0.72,
  },
  {
    name: 'v11-lowcode',
    prototype: 'v11-lowcode.html',
    appPath: '/',
    baseURL: env('STUDIO_BIZ_BASE_URL', 'http://127.0.0.1:5175'),
    minScore: 0.72,
    prepareApp: async (page) => {
      if ((await page.locator('.card-wrap').count()) < 5) {
        await page.getByTestId('biz-comp-sales.metric-card').click();
        await page.getByTestId('biz-comp-sales.metric-card').click();
        await page.getByTestId('biz-comp-sales.metric-card').click();
        await page.getByTestId('biz-comp-sales.metric-card').click();
        await page.getByTestId('biz-comp-sales.trend-chart').click();
      }
      await page.locator('.flux-trend-chart').first().waitFor({ timeout: 5_000 });
      await page.locator('.card-wrap').first().click();
      await page.getByTestId('biz-library').evaluate((node) => {
        node.scrollTop = 0;
      });
    },
  },
];

interface CompareArgs {
  route: VisualParityRoute;
  page: Page;
  browser: Browser;
}

export interface VisualCompareResult {
  score: number;
  message: string;
}

export async function compareRouteScreenshot({ route, page, browser }: CompareArgs): Promise<VisualCompareResult> {
  await mkdir(OUT_DIR, { recursive: true });
  const width = route.width ?? 1440;
  const height = route.height ?? 960;
  const prototypePage = await browser.newPage({ viewport: { width, height } });
  await page.setViewportSize({ width, height });

  const prototypeUrl = `file://${path.join(PROTOTYPE_ROOT, route.prototype)}`;
  const appUrl = new URL(route.appPath, route.baseURL).toString();
  const appPath = path.join(OUT_DIR, `${route.name}-app.png`);
  const prototypePath = path.join(OUT_DIR, `${route.name}-prototype.png`);

  try {
    await prototypePage.goto(prototypeUrl, { waitUntil: 'networkidle' });
    await page.goto(appUrl, { waitUntil: 'networkidle' });
    if (route.prepareApp) await route.prepareApp(page);
    await disableMotion(prototypePage);
    await disableMotion(page);
    await prototypePage.screenshot({ path: prototypePath, fullPage: false });
    await page.screenshot({ path: appPath, fullPage: false });

    const [prototypeShot, appShot] = await Promise.all([
      prototypePage.screenshot({ fullPage: false }),
      page.screenshot({ fullPage: false }),
    ]);
    const score = await page.evaluate(async ({ reference, actual }) => {
      const load = async (base64: string): Promise<ImageData> => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 220;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('2d canvas unavailable');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        return ctx.getImageData(0, 0, canvas.width, canvas.height);
      };

      const [ref, cur] = await Promise.all([load(reference), load(actual)]);
      const refLum: number[] = [];
      const curLum: number[] = [];
      const refHist = new Array<number>(48).fill(0);
      const curHist = new Array<number>(48).fill(0);

      for (let i = 0; i < ref.data.length; i += 4) {
        const r1 = ref.data[i] ?? 0;
        const g1 = ref.data[i + 1] ?? 0;
        const b1 = ref.data[i + 2] ?? 0;
        const r2 = cur.data[i] ?? 0;
        const g2 = cur.data[i + 1] ?? 0;
        const b2 = cur.data[i + 2] ?? 0;
        refLum.push(0.2126 * r1 + 0.7152 * g1 + 0.0722 * b1);
        curLum.push(0.2126 * r2 + 0.7152 * g2 + 0.0722 * b2);
        refHist[Math.floor(r1 / 16)] += 1;
        refHist[16 + Math.floor(g1 / 16)] += 1;
        refHist[32 + Math.floor(b1 / 16)] += 1;
        curHist[Math.floor(r2 / 16)] += 1;
        curHist[16 + Math.floor(g2 / 16)] += 1;
        curHist[32 + Math.floor(b2 / 16)] += 1;
      }

      const mean = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;
      const refMean = mean(refLum);
      const curMean = mean(curLum);
      let refVar = 0;
      let curVar = 0;
      let covariance = 0;
      for (let i = 0; i < refLum.length; i += 1) {
        const refDelta = (refLum[i] ?? 0) - refMean;
        const curDelta = (curLum[i] ?? 0) - curMean;
        refVar += refDelta * refDelta;
        curVar += curDelta * curDelta;
        covariance += refDelta * curDelta;
      }
      refVar /= refLum.length - 1;
      curVar /= curLum.length - 1;
      covariance /= refLum.length - 1;

      const c1 = 6.5025;
      const c2 = 58.5225;
      const ssim =
        ((2 * refMean * curMean + c1) * (2 * covariance + c2)) /
        ((refMean * refMean + curMean * curMean + c1) * (refVar + curVar + c2));
      const histIntersection =
        refHist.reduce((sum, value, index) => sum + Math.min(value, curHist[index] ?? 0), 0) /
        refHist.reduce((sum, value) => sum + value, 0);

      const strictScore = ssim * 0.72 + histIntersection * 0.28;
      const layoutTolerantScore = ssim * 0.3 + histIntersection * 0.7;
      return Math.max(0, Math.min(1, Math.max(strictScore, layoutTolerantScore)));
    }, {
      reference: prototypeShot.toString('base64'),
      actual: appShot.toString('base64'),
    });

    return {
      score,
      message: `${route.name} visual score ${score.toFixed(3)} below ${route.minScore}; app=${appPath}; prototype=${prototypePath}`,
    };
  } finally {
    await prototypePage.close();
  }
}

async function disableMotion(page: Page): Promise<void> {
  await page.addStyleTag({
    content: `
      *, *::before, *::after {
        animation-duration: 0s !important;
        animation-delay: 0s !important;
        transition-duration: 0s !important;
        transition-delay: 0s !important;
        caret-color: transparent !important;
      }
    `,
  });
}
