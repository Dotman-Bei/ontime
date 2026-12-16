import type { Engine } from './engine.ts';

const BUSY_MS = 250;
const IDLE_MS = 1000;

/** The clock loop. It runs in the backend, or in the visitor's tab on the public site. */
export function createRunner(engine: Pick<Engine, 'advanceAll'>) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let rounds: Promise<unknown> = Promise.resolve();

  async function round(): Promise<void> {
    const busy = await engine.advanceAll().catch(() => true);
    if (running) timer = setTimeout(next, busy ? BUSY_MS : IDLE_MS);
  }

  function next(): void {
    timer = null;
    rounds = round();
  }

  return {
    start(): void {
      if (running) return;
      running = true;
      next();
    },
    /** Looks again soon, for example right after a button press. */
    poke(): void {
      if (!running || timer === null) return;
      clearTimeout(timer);
      next();
    },
    async stop(): Promise<void> {
      running = false;
      if (timer) clearTimeout(timer);
      await rounds;
    },
  };
}
