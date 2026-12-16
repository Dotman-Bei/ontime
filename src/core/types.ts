export const STUBS_PER_TICKET = 5;

export type Trade = 'laundry' | 'tailor' | 'other';
export type Interval = 'hour' | 'half_day' | 'day';

/** A demo ticket's ready-by time is only known once the fee is locked. */
export type Schedule =
  | { kind: 'real'; readyByMs: number; interval: Interval }
  | { kind: 'demo' };

export type TicketStatus =
  | 'open'
  | 'locking'
  | 'unlocking'
  | 'running'
  | 'ready'
  | 'closing'
  | 'closed'
  | 'expired';

export type StubStatus =
  | 'unlocked'
  | 'locking'
  | 'locked'
  | 'returning'
  | 'returned'
  | 'paying'
  | 'paid';

/** Why a stub ended the way it did. */
export type StubReason = 'late' | 'collected' | 'waiting_over' | 'lock_failed' | 'lock_ended';

export type CloseReason = 'collected' | 'waiting_over' | 'all_returned';

export interface Stub {
  number: number;
  amountNaira: number;
  status: StubStatus;
  reason: StubReason | null;
  paymentHash: string | null;
  /** The release secret. It never leaves the engine, its store, and the call that pays the shop. */
  secret: string | null;
  finishedAtMs: number | null;
}

export interface TicketClock {
  readyByMs: number;
  intervalMs: number;
  waitingPeriodMs: number;
}

/** What a node can spend, and what it has locked, in shannons as decimal strings. */
export interface NodeBalance {
  availableShannons: string;
  lockedShannons: string;
}

export interface NodeBalances {
  customer: NodeBalance;
  shop: NodeBalance;
}

export interface Ticket {
  id: string;
  shopId: string;
  job: string;
  customerName: string | null;
  feeNaira: number;
  schedule: Schedule;
  status: TicketStatus;
  createdAtMs: number;
  /** The customer whose browser is locking, or locked, the fee. */
  customerId: string | null;
  lockStartedAtMs: number | null;
  lockedAtMs: number | null;
  clock: TicketClock | null;
  readyAtMs: number | null;
  collectedAtMs: number | null;
  closedAtMs: number | null;
  closeReason: CloseReason | null;
  failedLocks: number;
  balancesBefore: NodeBalances | null;
  stubs: Stub[];
}

export interface Shop {
  id: string;
  keyHash: string;
  name: string;
  trade: Trade;
  createdAtMs: number;
}

export interface Customer {
  id: string;
  keyHash: string;
  createdAtMs: number;
}

export interface NewTicketInput {
  job: string;
  customerName: string | null;
  feeNaira: number;
  schedule: Schedule;
}
