import { defineConfig, devices } from '@playwright/test';

const URL = 'http://127.0.0.1:4173';

// Checks the public site exactly as it is uploaded: built files, no backend.
export default defineConfig({
  testDir: 'e2e',
  timeout: 150_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], baseURL: URL },
  webServer: {
    command: 'npm run build:site && npx vite preview --outDir dist --host 127.0.0.1 --port 4173 --strictPort',
    url: URL,
    timeout: 120_000,
  },
});
