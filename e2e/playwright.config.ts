import { defineConfig } from '@playwright/test';

const port = Number(process.env.PORT ?? 4173);
// BASE_URL tests a page that is already served, with its trailing slash. Without it the config serves web/dist itself.
const baseURL = process.env.BASE_URL ?? `http://127.0.0.1:${port}/`;

export default defineConfig({
  testDir: './tests',
  timeout: 30_000,
  expect: { timeout: 8_000, toHaveScreenshot: { maxDiffPixelRatio: 0.002, threshold: 0.05 } },
  retries: 0,
  workers: Number(process.env.WORKERS ?? 1),
  snapshotPathTemplate: './tests/baseline/{arg}{ext}',
  use: { baseURL, viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  webServer: process.env.BASE_URL ? undefined : { command: `node serve.mjs ../web/dist ${port}`, url: baseURL, reuseExistingServer: false },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
