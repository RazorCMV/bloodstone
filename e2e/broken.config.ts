import { defineConfig } from '@playwright/test';
import all from './playwright.config.ts';

// The tests that break.mjs made wrong on purpose. Every one of them must fail.
export default defineConfig({
  ...all,
  testDir: './broken',
  outputDir: 'test-results-broken',
  expect: { timeout: 2_000, toHaveScreenshot: { maxDiffPixelRatio: 0.002 } },
});
