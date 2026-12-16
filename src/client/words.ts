import { formatNaira } from '../core/money.ts';
import type { Interval, StubStatus, TicketStatus } from '../core/types.ts';
import type { StubView, TicketView } from '../core/views.ts';

/** Plain words for every state. "Returned", never "failed". */
export const STUB_WORDS: Record<'customer' | 'shop', Record<StubStatus, string>> = {
  customer: {
    unlocked: 'Not locked yet',
    locking: 'Locking',
    locked: 'Locked',
    returning: 'Coming back to you',
    returned: 'Returned to you',
    paying: 'On its way to the shop',
    paid: 'Paid to the shop',
  },
  shop: {
    unlocked: 'Not locked yet',
    locking: 'Locking',
    locked: 'Locked for you',
    returning: 'Going back to the customer',
    returned: 'Returned to the customer',
    paying: 'On its way to you',
    paid: 'Paid to you',
  },
};

export const TICKET_WORDS: Record<TicketStatus, string> = {
  open: 'Waiting for the fee to be locked',
  locking: 'Locking the fee',
  unlocking: "The fee didn't lock. Everything is coming back",
  running: 'In progress',
  ready: 'Ready to collect',
  closing: 'Finishing the payments',
  closed: 'Finished',
  expired: 'Never locked in time',
};

export const INTERVAL_WORDS: Record<Interval, string> = {
  hour: 'hour',
  half_day: 'half day',
  day: 'day',
};

export const intervalWords = (ticket: Pick<TicketView, 'schedule'>): string =>
  ticket.schedule.kind === 'demo' ? '25 seconds' : INTERVAL_WORDS[ticket.schedule.interval];

/** Why a stub ended as it did, for the receipt. */
export function stubReason(stub: Pick<StubView, 'reason'>): string {
  switch (stub.reason) {
    case 'late':
      return 'The job was late';
    case 'collected':
      return 'The job was collected';
    case 'waiting_over':
      return 'Nobody came in the waiting period';
    case 'lock_failed':
      return "The fee didn't lock in full";
    case 'lock_ended':
      return 'The lock ended first';
    case null:
      return '';
  }
}

/** One sentence for the customer before they lock the fee. */
export const promise = (ticket: Pick<TicketView, 'stubNaira' | 'schedule'>): string =>
  `If it isn't ready on time, ${formatNaira(ticket.stubNaira)} comes back to you straight away, and again after every ${intervalWords(ticket)}.`;

/** "1 h 05 min", "2 min 09 s", "14 s". */
export function formatTimeLeft(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const [days, hours] = [Math.floor(seconds / 86_400), Math.floor((seconds % 86_400) / 3600)];
  const [minutes, rest] = [Math.floor((seconds % 3600) / 60), seconds % 60];
  const two = (value: number): string => String(value).padStart(2, '0');
  if (days > 0) return `${days} d ${two(hours)} h`;
  if (hours > 0) return `${hours} h ${two(minutes)} min`;
  if (minutes > 0) return `${minutes} min ${two(rest)} s`;
  return `${rest} s`;
}

export const formatMoment = (ms: number): string =>
  new Date(ms).toLocaleString('en-NG', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

export interface ReturnStep {
  stub: number;
  /** Null on a demo ticket, whose clock starts when the fee is locked. */
  atMs: number | null;
  when: string;
  returnedNaira: number;
  shopKeepsNaira: number;
}
