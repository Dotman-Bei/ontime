import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import { createDesk } from '../core/desk.ts';
import { createEngine } from '../core/engine.ts';
import { createMemoryKeyValue } from '../core/key-value.ts';
import { createMutex } from '../core/mutex.ts';
import { createRunner } from '../core/runner.ts';
import { createLiveFiber } from '../fiber/live-fiber.ts';
import { createSimulatedFiber } from '../sim/simulated-fiber.ts';
import { createApp } from './app.ts';
import type { Settings } from './settings.ts';
import { createSqliteStore } from './sqlite-store.ts';

export interface BackendOptions {
  siteDir?: string;
  now?: () => number;
  log?: (line: string) => void;
}

const describeError = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Starts the engine, its clock loop and the HTTP server. Used by `main.ts` and by tests. */
export async function startBackend(settings: Settings, options: BackendOptions = {}) {
  const { siteDir, now = Date.now, log = console.log } = options;
  const store = createSqliteStore(settings.dbFile);
  const fiber =
    settings.driver === 'live'
      ? createLiveFiber(settings)
      : createSimulatedFiber(createMemoryKeyValue(), now);

  let lastTrouble = '';
  const engine = createEngine({
    store,
    fiber,
    exclusive: createMutex(),
    now,
    onTrouble(about, error) {
      // The loop tries again every second, so say each new problem once.
      const line = `${about}: ${describeError(error)}`;
      if (line !== lastTrouble) log(line);
      lastTrouble = line;
    },
  });
  const runner = createRunner(engine);
  const app = createApp({
    desk: createDesk(engine, fiber.kind, now),
    mode: { payments: fiber.kind, runsIn: 'backend', keepsData: true },
    poke: runner.poke,
    ...(siteDir ? { siteDir } : {}),
    logError: (error) => log(describeError(error)),
  });

  const server = serve({ fetch: app.fetch, hostname: settings.host, port: settings.port });
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  runner.start();
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://${settings.host}:${port}`,
    async stop(): Promise<void> {
      await runner.stop();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      store.close();
    },
  };
}
