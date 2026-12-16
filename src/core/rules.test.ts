import { describe, expect, it } from 'vitest';
import {
  failLock,
  LOCK_LIMIT_MS,
  newTicket,
  pressCollected,
  pressNotReady,
  pressReady,
  settle,
  startLock,
  updateStub,
} from './rules.ts';
import type { Ticket } from './types.ts';

const at = (time: string, day = 17): number => Date.parse(`2026-12-${day}T${time}:00Z`);

/** Five stubs of ₦1,000, ready by 16:00, one back each hour, locked at 09:00. */
function running(): Ticket {
  const schedule = { kind: 'real', readyByMs: at('16:00'), interval: 'hour' } as const;
  const input = { job: 'Bag of laundry', customerName: null, feeNaira: 5000, schedule };
  const secrets = [1, 2, 3, 4, 5].map((n) => ({ secret: `0x${n}`, paymentHash: `0xh${n}` }));
  let ticket = startLock(newTicket('t1', 's1', input, at('08:00')), 'c1', secrets, null, at('09:00'));
  for (const { number } of ticket.stubs) ticket = updateStub(ticket, number, { status: 'locked' });
  return settle(ticket, at('09:00'));
}

const count = (ticket: Ticket) => ({
  returned: ticket.stubs.filter((stub) => stub.status === 'returning').length,
  paid: ticket.stubs.filter((stub) => stub.status === 'paying').length,
});

/** Runs the clock minute by minute, pressing buttons at the given times. */
function play(presses: [number, 'ready' | 'not_ready' | 'collected'][], untilMs: number): Ticket {
  let ticket = running();
  for (let now = at('09:00'); now <= untilMs; now += 60_000) {
    ticket = settle(ticket, now);
    for (const [when, button] of presses) {
      if (when !== now) continue;
      if (button === 'ready') ticket = pressReady(ticket, now);
      if (button === 'not_ready') ticket = settle(pressNotReady(ticket), now);
      if (button === 'collected') ticket = pressCollected(ticket, now);
    }
  }
  return ticket;
}

describe('the worked examples in the spec', () => {
  it.each([
    ['ready 15:30, collected', [[at('15:30'), 'ready'], [at('18:00'), 'collected']], 0, 5],
    ['ready at exactly 16:00, collected', [[at('16:00'), 'ready'], [at('18:00'), 'collected']], 1, 4],
    ['ready 17:30, collected', [[at('17:30'), 'ready'], [at('18:30'), 'collected']], 2, 3],
    ['never ready, collected 17:30', [[at('17:30'), 'collected']], 2, 3],
    [
      'a false ready, then a real one',
      [[at('15:50'), 'ready'], [at('17:10'), 'not_ready'], [at('17:40'), 'ready'], [at('18:30'), 'collected']],
      2,
      3,
    ],
    ['never ready, never collected', [], 5, 0],
    ['ready 15:30, never collected', [[at('15:30'), 'ready']], 0, 5],
  ] as [string, [number, 'ready' | 'not_ready' | 'collected'][], number, number][])(
    '%s',
    (_name, presses, returned, paid) => {
      expect(count(play(presses, at('23:00', 18)))).toEqual({ returned, paid });
    },
  );

  it('pays the shop exactly when the waiting period ends', () => {
    const ready = pressReady(settle(running(), at('15:30')), at('15:30'));
    expect(settle(ready, at('15:30', 18) - 1).status).toBe('ready');
    expect(settle(ready, at('15:30', 18))).toMatchObject({ status: 'closing', closeReason: 'waiting_over' });
  });
});

describe('settle', () => {
  it('catches up after a long gap, as if the clock had run all along', () => {
    expect(count(settle(running(), at('18:10')))).toEqual({ returned: 3, paid: 0 });
    expect(settle(running(), at('09:00', 20))).toMatchObject({ status: 'closing', closeReason: 'all_returned' });
  });

  it('never changes a decision that was already made', () => {
    const closing = pressCollected(settle(running(), at('17:30')), at('17:30'));
    expect(settle(closing, at('23:00'))).toBe(closing);
  });

  it('gives every stub back when the lock takes too long, then opens the ticket again', () => {
    const open = newTicket('t', 's', { job: 'j', customerName: null, feeNaira: 5000, schedule: { kind: 'demo' } }, 0);
    const secrets = [1, 2, 3, 4, 5].map((n) => ({ secret: `0x${n}`, paymentHash: `0xh${n}` }));
    const locking = updateStub(startLock(open, 'c1', secrets, null, 0), 1, { status: 'locked' });
    expect(settle(locking, LOCK_LIMIT_MS - 1)).toBe(locking);
    let failed = settle(locking, LOCK_LIMIT_MS);
    expect(failed.status).toBe('unlocking');
    expect(failed).toEqual(failLock(locking));
    for (const { number } of failed.stubs) failed = updateStub(failed, number, { status: 'returned' });
    expect(settle(failed, LOCK_LIMIT_MS)).toMatchObject({ status: 'open', customerId: null, failedLocks: 1 });
  });

  it('expires a ticket that was never locked', () => {
    const schedule = { kind: 'real', readyByMs: 1000, interval: 'day' } as const;
    const open = newTicket('t', 's', { job: 'j', customerName: null, feeNaira: 500, schedule }, 0);
    expect(settle(open, 999).status).toBe('open');
    expect(settle(open, 1000).status).toBe('expired');
  });
});

describe('the buttons', () => {
  it('refuses Ready twice, and It is not ready before Ready', () => {
    const ready = pressReady(running(), at('10:00'));
    expect(() => pressReady(ready, at('10:01'))).toThrow('stage');
    expect(() => pressNotReady(running())).toThrow('stage');
  });
});
