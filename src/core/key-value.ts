import type { Records, TicketStore } from './ports.ts';

/** The smallest storage both a browser and a test can offer. */
export interface KeyValue {
  get(key: string): string | null;
  set(key: string, value: string): void;
  keys(): string[];
}

export function createMemoryKeyValue(): KeyValue {
  const entries = new Map<string, string>();
  return {
    get: (key) => entries.get(key) ?? null,
    set: (key, value) => void entries.set(key, value),
    keys: () => [...entries.keys()],
  };
}

export function createKeyValueStore(storage: KeyValue): TicketStore {
  /** An entry that can't be read counts as missing, so one damaged entry never breaks the rest. */
  const read = <T>(key: string): T | null => {
    try {
      return JSON.parse(storage.get(key) ?? 'null') as T | null;
    } catch {
      return null;
    }
  };
  return {
    async get<K extends keyof Records>(kind: K, id: string) {
      return read<Records[K]>(`${kind}:${id}`);
    },
    async put(kind, record) {
      storage.set(`${kind}:${record.id}`, JSON.stringify(record));
    },
    async all<K extends keyof Records>(kind: K) {
      return storage
        .keys()
        .filter((key) => key.startsWith(`${kind}:`))
        .flatMap((key) => read<Records[K]>(key) ?? []);
    },
  };
}
