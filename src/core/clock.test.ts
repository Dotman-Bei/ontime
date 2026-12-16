import { describe, expect, it } from 'vitest';
import { clockFor, lockTimes, returnTimeMs, stubsDueBack, windowMs } from './clock.ts';

const at = (time: string): number => Date.parse(`2026-12-17T${time}:00Z`);
const HOUR = 3_600_000;
const clock = clockFor({ kind: 'real', readyByMs: at('16:00'), interval: 'hour' }, at('09:00'));

describe('stubsDueBack', () => {
  it.each([
    ['15:30', 0],
    ['16:00', 1],
    ['16:59', 1],
    ['17:00', 2],
    ['17:30', 2],
    ['19:59', 4],
    ['20:00', 5],
    ['23:00', 5],
  ])('at %s, %i stubs are due back', (time, due) => {
    expect(stubsDueBack(clock, at(time))).toBe(due);
  });

  it('counts nothing one millisecond before ready-by', () => {
    expect(stubsDueBack(clock, at('16:00') - 1)).toBe(0);
    expect(stubsDueBack(clock, at('17:00') - 1)).toBe(1);
  });
});

describe('clockFor', () => {
  it('starts a demo ticket 30 seconds after the lock, then every 25 seconds', () => {
    const demo = clockFor({ kind: 'demo' }, 1_000_000);
    expect(returnTimeMs(demo, 1)).toBe(1_030_000);
    expect(returnTimeMs(demo, 2)).toBe(1_055_000);
    expect(returnTimeMs(demo, 5)).toBe(1_130_000);
  });
});

describe('lockTimes', () => {
  it('covers the whole ticket plus the node safety margin', () => {
    expect(windowMs(clock, at('09:00'))).toBe(7 * HOUR + 4 * HOUR + 24 * HOUR);
    const times = lockTimes(clock, at('09:00'));
    expect(times.finalExpiryDeltaMs).toBe(35 * HOUR + 160 * 60_000);
    expect(times.tlcExpiryLimitMs - times.finalExpiryDeltaMs).toBe(6 * HOUR);
  });

  it('never goes below the node minimum of 160 minutes', () => {
    expect(lockTimes(clock, at('09:00') + 90 * 24 * HOUR).finalExpiryDeltaMs).toBe(160 * 60_000);
  });
});
