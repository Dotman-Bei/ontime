import { cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach } from 'vitest';
import { createInBrowserApi } from '../client/api.ts';
import type { OnTimeApi } from '../client/api.ts';
import { startDemo } from '../client/demo.ts';
import { OnTimeProvider } from '../client/hooks.tsx';
import { createMemoryKeyValue } from '../core/key-value.ts';
import { Pages } from './pages.tsx';

/** Long enough for a page that asks again every 400 ms. */
export const SLOW = { timeout: 9000 };

const running: { stop(): Promise<void> }[] = [];

/** One browser, with the real engine and simulated payments in it, and a clock a test can move on. */
export function createBrowser({ keepsData = true } = {}) {
  let ahead = 0;
  const api = createInBrowserApi({ storage: createMemoryKeyValue(), keepsData }, () => Date.now() + ahead);
  running.push(api);
  return {
    api: api as OnTimeApi,
    later: (ms: number): void => {
      ahead += ms;
    },
    demo: (): Promise<string> => startDemo(api, () => undefined),
    open: (path: string, shown: OnTimeApi = api) =>
      render(
        <OnTimeProvider api={shown}>
          <MemoryRouter initialEntries={[path]}>
            <Pages />
          </MemoryRouter>
        </OnTimeProvider>,
      ),
  };
}

afterEach(async () => {
  cleanup();
  await Promise.all(running.splice(0).map((api) => api.stop()));
});
