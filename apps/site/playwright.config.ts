import { defineConfig } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const port = process.env.YUNYUE_TEST_PORT || '3193';
process.env.YUNYUE_TEST_PASSWORD ||= randomBytes(24).toString('base64url');
process.env.YUNYUE_TEST_INSTALL ||= mkdtempSync(join(tmpdir(), 'yunyue-site-test-'));
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  timeout: 45000,
  workers: 2,
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node scripts/test-server.mjs',
    url: `http://127.0.0.1:${port}/admin/login`,
    timeout: 90000,
    reuseExistingServer: false,
  },
});
