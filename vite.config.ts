import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The public site is the default build: no backend address, so payments are simulated in the browser.
// `--mode live` builds the version that the local backend serves.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: {
    __ONTIME_BACKEND__: JSON.stringify(
      process.env['VITE_ONTIME_BACKEND'] ?? (mode === 'live' ? '/api' : ''),
    ),
  },
  build: { sourcemap: false },
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.ts'],
    testTimeout: 15_000,
  },
}));
