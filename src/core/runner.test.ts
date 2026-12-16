import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRunner } from './runner.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('looks every second when quiet, four times a second when money moves, and survives an error', async () => {
  const advanceAll = vi.fn(async () => false);
  const runner = createRunner({ advanceAll });
  runner.start();
  await vi.advanceTimersByTimeAsync(3000);
  expect(advanceAll).toHaveBeenCalledTimes(4);

  advanceAll.mockRejectedValueOnce(new Error('network'));
  advanceAll.mockResolvedValue(true);
  await vi.advanceTimersByTimeAsync(1000);
  const before = advanceAll.mock.calls.length;
  await vi.advanceTimersByTimeAsync(1000);
  expect(advanceAll.mock.calls.length - before).toBe(4);

  await runner.stop();
  const stopped = advanceAll.mock.calls.length;
  await vi.advanceTimersByTimeAsync(5000);
  expect(advanceAll).toHaveBeenCalledTimes(stopped);
});

it('looks at once when poked, without starting a second loop', async () => {
  const advanceAll = vi.fn(async () => false);
  const runner = createRunner({ advanceAll });
  runner.start();
  await vi.advanceTimersByTimeAsync(100);
  runner.poke();
  runner.poke();
  await vi.advanceTimersByTimeAsync(0);
  expect(advanceAll).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1000);
  expect(advanceAll).toHaveBeenCalledTimes(3);
  await runner.stop();
});
