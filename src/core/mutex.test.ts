import { expect, it } from 'vitest';
import { createMutex } from './mutex.ts';

it('runs work on one key in order, even after a failure, and leaves other keys alone', async () => {
  const exclusive = createMutex();
  const log: string[] = [];
  const work = (name: string, ms: number, fail = false) => async () => {
    log.push(`${name} starts`);
    await new Promise((resolve) => setTimeout(resolve, ms));
    log.push(`${name} ends`);
    if (fail) throw new Error(name);
  };
  const results = await Promise.allSettled([
    exclusive('a', work('first', 20, true)),
    exclusive('a', work('second', 1)),
    exclusive('b', work('other', 1)),
  ]);
  expect(results.map((result) => result.status)).toEqual(['rejected', 'fulfilled', 'fulfilled']);
  expect(log.indexOf('first ends')).toBeLessThan(log.indexOf('second starts'));
  expect(log.indexOf('other ends')).toBeLessThan(log.indexOf('first ends'));
});
