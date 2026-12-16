import { STUBS_PER_TICKET } from './types.ts';
import type { Interval, Schedule, TicketClock } from './types.ts';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const INTERVAL_MS: Record<Interval, number> = {
  hour: HOUR,
  half_day: 12 * HOUR,
  day: DAY,
};
export const WAITING_PERIOD_MS = DAY;

export const DEMO_READY_AFTER_LOCK_MS = 30 * SECOND;
export const DEMO_INTERVAL_MS = 25 * SECOND;
export const DEMO_WAITING_PERIOD_MS = 2 * MINUTE;

/** A lock may not need to hold longer than this. */
export const MAX_WINDOW_MS = 13 * DAY;
const NODE_SAFETY_MS = 160 * MINUTE;
const ROUTE_ALLOWANCE_MS = 6 * HOUR;

/** The clock a ticket runs on if its fee were locked at `nowMs`. */
export function clockFor(schedule: Schedule, nowMs: number): TicketClock {
  if (schedule.kind === 'demo') {
    return {
      readyByMs: nowMs + DEMO_READY_AFTER_LOCK_MS,
      intervalMs: DEMO_INTERVAL_MS,
      waitingPeriodMs: DEMO_WAITING_PERIOD_MS,
    };
  }
  return {
    readyByMs: schedule.readyByMs,
    intervalMs: INTERVAL_MS[schedule.interval],
    waitingPeriodMs: WAITING_PERIOD_MS,
  };
}

/** When stub `number` (1 to 5) goes back, if the job is still not ready. */
export const returnTimeMs = (clock: TicketClock, number: number): number =>
  clock.readyByMs + (number - 1) * clock.intervalMs;

/** How many stubs are due back when the clock stops, or is read, at `clockEndMs`. */
export function stubsDueBack(clock: TicketClock, clockEndMs: number): number {
  if (clockEndMs < clock.readyByMs) return 0;
  const wholeIntervals = Math.floor((clockEndMs - clock.readyByMs) / clock.intervalMs);
  return Math.min(STUBS_PER_TICKET, 1 + wholeIntervals);
}

/** From now to the ticket's last possible moment: ready-by, four intervals, the waiting period. */
export const windowMs = (clock: TicketClock, nowMs: number): number =>
  returnTimeMs(clock, STUBS_PER_TICKET) + clock.waitingPeriodMs - nowMs;

export interface LockTimes {
  finalExpiryDeltaMs: number;
  tlcExpiryLimitMs: number;
}

/** How long the node must hold a stub (spec section 7). */
export function lockTimes(clock: TicketClock, nowMs: number): LockTimes {
  const finalExpiryDeltaMs = Math.max(0, windowMs(clock, nowMs)) + NODE_SAFETY_MS;
  return { finalExpiryDeltaMs, tlcExpiryLimitMs: finalExpiryDeltaMs + ROUTE_ALLOWANCE_MS };
}
