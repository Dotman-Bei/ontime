import { clockFor, stubsDueBack } from './clock.ts';
import { Refusal } from './errors.ts';
import { STUBS_PER_TICKET } from './types.ts';
import type { CloseReason, NewTicketInput, NodeBalances, Stub, StubReason, Ticket } from './types.ts';

/** All five stubs must be locked within this time, or every one goes back. */
export const LOCK_LIMIT_MS = 60_000;
/** How long an unlocked demo ticket stays open. A real one stays open until its ready-by time. */
export const DEMO_OPEN_MS = 24 * 3_600_000;

const freshStubs = (feeNaira: number): Stub[] =>
  Array.from({ length: STUBS_PER_TICKET }, (_, position) => ({
    number: position + 1,
    amountNaira: feeNaira / STUBS_PER_TICKET,
    status: 'unlocked',
    reason: null,
    paymentHash: null,
    secret: null,
    finishedAtMs: null,
  }));

export function newTicket(id: string, shopId: string, input: NewTicketInput, nowMs: number): Ticket {
  return {
    id,
    shopId,
    job: input.job,
    customerName: input.customerName,
    feeNaira: input.feeNaira,
    schedule: input.schedule,
    status: 'open',
    createdAtMs: nowMs,
    customerId: null,
    lockStartedAtMs: null,
    lockedAtMs: null,
    clock: null,
    readyAtMs: null,
    collectedAtMs: null,
    closedAtMs: null,
    closeReason: null,
    failedLocks: 0,
    balancesBefore: null,
    stubs: freshStubs(input.feeNaira),
  };
}

export const updateStub = (ticket: Ticket, number: number, change: Partial<Stub>): Ticket => ({
  ...ticket,
  stubs: ticket.stubs.map((stub) => (stub.number === number ? { ...stub, ...change } : stub)),
});

/** Decides the ending of every stub that matches. A decision is only ever made for a held stub. */
function decide(
  ticket: Ticket,
  matches: (stub: Stub) => boolean,
  status: 'returning' | 'paying',
  reason: StubReason,
): Ticket {
  if (!ticket.stubs.some(matches)) return ticket;
  return {
    ...ticket,
    stubs: ticket.stubs.map((stub) => (matches(stub) ? { ...stub, status, reason } : stub)),
  };
}

export function startLock(
  ticket: Ticket,
  customerId: string,
  secrets: { secret: string; paymentHash: string }[],
  balancesBefore: NodeBalances | null,
  nowMs: number,
): Ticket {
  return {
    ...ticket,
    status: 'locking',
    customerId,
    lockStartedAtMs: nowMs,
    balancesBefore,
    stubs: ticket.stubs.map((stub, position) => ({ ...stub, ...secrets[position], status: 'locking' })),
  };
}

/** One stub could not be locked, so every stub of this attempt goes back. */
export const failLock = (ticket: Ticket): Ticket => ({
  ...decide(
    ticket,
    (stub) => stub.status === 'locking' || stub.status === 'locked',
    'returning',
    'lock_failed',
  ),
  status: 'unlocking',
});

const payRest = (ticket: Ticket, reason: 'collected' | 'waiting_over'): Ticket => ({
  ...decide(ticket, (stub) => stub.status === 'locked', 'paying', reason),
  status: 'closing',
  closeReason: reason satisfies CloseReason,
});

function settleOnce(ticket: Ticket, nowMs: number): Ticket {
  switch (ticket.status) {
    case 'open': {
      const { schedule } = ticket;
      const endsAt = schedule.kind === 'real' ? schedule.readyByMs : ticket.createdAtMs + DEMO_OPEN_MS;
      return nowMs >= endsAt ? { ...ticket, status: 'expired' } : ticket;
    }
    case 'locking': {
      if (ticket.stubs.every((stub) => stub.status === 'locked')) {
        const clock = clockFor(ticket.schedule, nowMs);
        return { ...ticket, status: 'running', lockedAtMs: nowMs, clock };
      }
      return nowMs - (ticket.lockStartedAtMs ?? nowMs) >= LOCK_LIMIT_MS ? failLock(ticket) : ticket;
    }
    case 'unlocking': {
      if (!ticket.stubs.every((stub) => stub.status === 'returned')) return ticket;
      return {
        ...ticket,
        status: 'open',
        customerId: null,
        lockStartedAtMs: null,
        balancesBefore: null,
        failedLocks: ticket.failedLocks + 1,
        stubs: freshStubs(ticket.feeNaira),
      };
    }
    case 'running':
    case 'ready': {
      if (!ticket.clock) return ticket;
      const due = stubsDueBack(ticket.clock, ticket.readyAtMs ?? nowMs);
      const decided = decide(
        ticket,
        (stub) => stub.status === 'locked' && stub.number <= due,
        'returning',
        'late',
      );
      if (due === STUBS_PER_TICKET) return { ...decided, status: 'closing', closeReason: 'all_returned' };
      const waitingOver =
        ticket.readyAtMs !== null && nowMs >= ticket.readyAtMs + ticket.clock.waitingPeriodMs;
      return waitingOver ? payRest(decided, 'waiting_over') : decided;
    }
    case 'closing': {
      const finished = ticket.stubs.every((stub) => stub.status === 'returned' || stub.status === 'paid');
      return finished ? { ...ticket, status: 'closed', closedAtMs: nowMs } : ticket;
    }
    case 'closed':
    case 'expired':
      return ticket;
  }
}

/** Brings a ticket up to date with the clock and with what its stubs have done. */
export function settle(ticket: Ticket, nowMs: number): Ticket {
  let current = ticket;
  for (;;) {
    const next = settleOnce(current, nowMs);
    if (next === current) return current;
    current = next;
  }
}

/** The three buttons. Each expects a ticket that `settle` has just brought up to date. */
export function pressReady(ticket: Ticket, nowMs: number): Ticket {
  if (ticket.status !== 'running') throw new Refusal('wrong_moment');
  return { ...ticket, status: 'ready', readyAtMs: nowMs };
}

export function pressNotReady(ticket: Ticket): Ticket {
  if (ticket.status !== 'ready') throw new Refusal('wrong_moment');
  return { ...ticket, status: 'running', readyAtMs: null };
}

export function pressCollected(ticket: Ticket, nowMs: number): Ticket {
  if (ticket.status !== 'running' && ticket.status !== 'ready') throw new Refusal('wrong_moment');
  return { ...payRest(ticket, 'collected'), collectedAtMs: nowMs };
}

/** True while money is moving, so the loop should look again soon. */
export const isBusy = (ticket: Ticket): boolean =>
  ticket.stubs.some((stub) => ['locking', 'returning', 'paying'].includes(stub.status));

export const isFinished = (ticket: Ticket): boolean =>
  ticket.status === 'closed' || ticket.status === 'expired';
