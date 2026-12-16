import { createMemoryKeyValue } from '../core/key-value.ts';
import type { KeyValue } from '../core/key-value.ts';
import { createMutex } from '../core/mutex.ts';
import type { Exclusive } from '../core/ports.ts';

const PREFIX = 'ontime:';

export interface BrowserStorage {
  storage: KeyValue;
  /** False when the browser blocks storage: everything then lasts only until the tab closes. */
  keepsData: boolean;
}

export function openBrowserStorage(find: () => Storage = () => window.localStorage): BrowserStorage {
  try {
    const local = find();
    local.setItem(`${PREFIX}test`, '1');
    local.removeItem(`${PREFIX}test`);
    return {
      keepsData: true,
      storage: {
        get: (key) => local.getItem(PREFIX + key),
        set: (key, value) => local.setItem(PREFIX + key, value),
        keys: () =>
          Array.from({ length: local.length }, (_, index) => local.key(index) ?? '')
            .filter((key) => key.startsWith(PREFIX))
            .map((key) => key.slice(PREFIX.length)),
      },
    };
  } catch {
    return { keepsData: false, storage: createMemoryKeyValue() };
  }
}

/** Two tabs of one browser share their data, so they take turns through the browser's own locks. */
export function createBrowserExclusive(): Exclusive {
  const locks = globalThis.navigator?.locks;
  if (!locks) return createMutex();
  return async (key, work) => {
    let result: { value: Awaited<ReturnType<typeof work>> } | null = null;
    await locks.request(PREFIX + key, async () => {
      result = { value: await work() };
    });
    return (result as unknown as { value: Awaited<ReturnType<typeof work>> }).value;
  };
}
