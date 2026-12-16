import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Records, TicketStore } from '../core/ports.ts';

/**
 * Tickets, shops and customers in one SQLite file. The file holds release secrets, so it stays on
 * the backend's computer and out of git.
 */
export function createSqliteStore(file: string): TicketStore & { close(): void } {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  // FULL: once a decision is saved, it survives a power cut.
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');
  db.exec('CREATE TABLE IF NOT EXISTS records (kind TEXT, id TEXT, body TEXT NOT NULL, PRIMARY KEY (kind, id))');
  const one = db.prepare('SELECT body FROM records WHERE kind = ? AND id = ?');
  const many = db.prepare('SELECT body FROM records WHERE kind = ?');
  const write = db.prepare('INSERT OR REPLACE INTO records (kind, id, body) VALUES (?, ?, ?)');
  const read = <T>(row: unknown): T => JSON.parse((row as { body: string }).body) as T;

  return {
    async get<K extends keyof Records>(kind: K, id: string) {
      const row = one.get(kind, id);
      return row ? read<Records[K]>(row) : null;
    },
    async put(kind, record) {
      write.run(kind, record.id, JSON.stringify(record));
    },
    async all<K extends keyof Records>(kind: K) {
      return many.all(kind).map((row) => read<Records[K]>(row));
    },
    close: () => db.close(),
  };
}
