import { defineConfig } from '@playwright/test';
import all from './playwright.config.ts';

// Blood Browser in place of Chromium. Without CDP_URL Playwright launches it itself.
export default defineConfig({
  ...all,
  // Its text edges differ slightly from Chromium's: 0.22 % of the pixels when this was written.
  expect: { timeout: 8_000, toHaveScreenshot: { maxDiffPixelRatio: 0.005, threshold: 0.05 } },
  outputDir: 'test-results-bb',
  projects: [{ name: 'blood-browser', use: { browserName: 'chromium', launchOptions: { executablePath: new URL('./.blood-browser/blood-browser', import.meta.url).pathname } } }],
});
