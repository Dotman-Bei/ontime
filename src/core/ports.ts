import type { LockTimes } from './clock.ts';
import type { Customer, NodeBalances, Shop, Ticket } from './types.ts';

/** Where one stub's money is, read from both nodes. */
export type HoldState =
  | 'absent' // no invoice yet
  | 'unsent' // invoice made, nothing sent
  | 'sending' // sent, not locked yet
  | 'locked'
  | 'going_back'
  | 'returned'
  | 'being_paid'
  | 'paid';

export interface HoldLook {
  state: HoldState;
  invoice: string | null;
  payment: string | null;
}

export interface NewHold extends LockTimes {
  paymentHash: string;
  amountNaira: number;
  description: string;
}

export type ChannelState = 'none' | 'opening' | 'ready' | 'failed';

export interface ChannelLook {
  state: ChannelState;
  paymentsInFlight: number;
  balances: NodeBalances | null;
}

/** The payment network did not answer. Nothing is decided: try again later. */
export class FiberUnreachable extends Error {
  override readonly name = 'FiberUnreachable';
}

/** The payment network answered and said no. */
export class FiberRefused extends Error {
  override readonly name = 'FiberRefused';
}

/** Everything the engine asks of Fiber. The real and the simulated version both follow it. */
export interface FiberPort {
  readonly kind: 'live' | 'simulated';
  /** Opens the channel if there is none. Safe to call again and again. */
  ensureChannel(): Promise<ChannelState>;
  channel(): Promise<ChannelLook>;
  createHold(hold: NewHold): Promise<void>;
  sendHold(paymentHash: string, tlcExpiryLimitMs: number): Promise<void>;
  look(paymentHash: string): Promise<HoldLook>;
  release(paymentHash: string, secret: string): Promise<void>;
  giveBack(paymentHash: string): Promise<void>;
}

export interface Records {
  ticket: Ticket;
  shop: Shop;
  customer: Customer;
}

export interface TicketStore {
  get<K extends keyof Records>(kind: K, id: string): Promise<Records[K] | null>;
  put<K extends keyof Records>(kind: K, record: Records[K]): Promise<void>;
  all<K extends keyof Records>(kind: K): Promise<Records[K][]>;
}

/** Runs one piece of work at a time per key. */
export type Exclusive = <T>(key: string, work: () => Promise<T>) => Promise<T>;

export type Now = () => number;
