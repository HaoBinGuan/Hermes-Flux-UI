import { defineConfig, devices } from '@playwright/test';

const CHAT_BASE_URL = process.env['CHAT_BASE_URL'] ?? 'http://127.0.0.1:5173';
const STUDIO_BASE_URL = process.env['STUDIO_BASE_URL'] ?? 'http://127.0.0.1:5174';
const STUDIO_BIZ_BASE_URL = process.env['STUDIO_BIZ_BASE_URL'] ?? 'http://127.0.0.1:5175';
const WEB_BASE_URL = process.env['WEB_BASE_URL'] ?? 'http://127.0.0.1:5180';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  fullyParallel: false,
  reporter: [['list']],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 10_000,
  },
  metadata: {
    STUDIO_BASE_URL,
    STUDIO_BIZ_BASE_URL,
  },
  projects: [
    {
      name: 'chat-demo',
      testMatch:
        /chat-demo\.spec\.ts|smoke\.spec\.ts|studio|chat-interaction\.spec\.ts|studio-export-replay\.spec\.ts|no-dead-buttons\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: CHAT_BASE_URL,
      },
    },
    {
      name: 'flux-ui-web',
      testMatch: /prototype-parity\.spec\.ts|admin-prototype-parity\.spec\.ts|visual-parity\.spec\.ts|docs-feedback\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: WEB_BASE_URL,
      },
    },
  ],
});
