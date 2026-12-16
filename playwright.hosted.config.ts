import { readFileSync } from 'node:fs';
import { defineConfig } from '@playwright/test';
import local from './playwright.config.ts';

const record = JSON.parse(readFileSync('docs/evidence/public-site.json', 'utf8')) as { address: string };

// The same checks, against the site the public sees.
export default defineConfig({
  testDir: 'e2e',
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  reporter: 'list',
  use: { ...local.use, baseURL: record.address },
});
