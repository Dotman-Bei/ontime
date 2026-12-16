import { DEMO_INTERVAL_MS, DEMO_WAITING_PERIOD_MS, INTERVAL_MS, WAITING_PERIOD_MS, returnTimeMs, stubsDueBack } from './clock.ts';
import type { ChannelState } from './ports.ts';
import { STUBS_PER_TICKET } from './types.ts';
import type {
  CloseReason,
  NodeBalances,
  Schedule,
  StubReason,
  StubStatus,
  Ticket,
  TicketStatus,
  Trade,
} from './types.ts';

/** What pages see. Built field by field, so a release secret can't slip through. */

export interface StubView {
  number: number;
  amountNaira: number;
  status: StubStatus;
  reason: StubReason | null;
  finishedAtMs: number | null;
}

export interface ShopRecord {
  finished: number;
  onTime: number;
  late: number;
  stubsReturned: number;
}

export interface Viewer {
  shopId: string | null;
  customerId: string | null;
}

export interface TicketView {
  id: string;
  shop: { name: string; trade: Trade; record: ShopRecord };
  job: string;
  customerName: string | null;
  feeNaira: number;
  stubNaira: number;
  schedule: Schedule;
  intervalMs: number;
  waitingPeriodMs: number;
  status: TicketStatus;
  closeReason: CloseReason | null;
  /** How a closed ticket ended for the shop's record. */
  outcome: 'on_time' | 'late' | null;
  failedLocks: number;
  stubs: StubView[];
  stubsLocked: number;
  returnedNaira: number;
  paidNaira: number;
  createdAtMs: number;
  lockedAtMs: number | null;
  readyByMs: number | null;
  nextReturnAtMs: number | null;
  readyAtMs: number | null;
  waitingEndsAtMs: number | null;
  collectedAtMs: number | null;
  closedAtMs: number | null;
  /** The engine's clock when this view was made. Count down from this, not from the device's clock. */
  nowMs: number;
  viewer: { isShop: boolean; isCustomer: boolean; lockedElsewhere: boolean };
  can: { lock: boolean; ready: boolean; collected: boolean; notReady: boolean };
}

export interface ShopView {
  name: string;
  trade: Trade;
  channel: ChannelState | 'unreachable';
  record: ShopRecord;
  earnedNaira: number;
  tickets: TicketView[];
}

export interface PurseView {
  startNaira: number;
  availableNaira: number;
  lockedNaira: number;
  paidNaira: number;
}

export interface ProofView {
  payments: 'live' | 'simulated';
  stubs: { number: number; paymentHash: string | null; invoice: string | null; payment: string | null }[];
  before: NodeBalances | null;
  now: NodeBalances | null;
}

export interface ModeView {
  payments: 'live' | 'simulated';
  runsIn: 'backend' | 'browser';
  /** False when the browser blocks storage, so tickets last only until the tab closes. */
  keepsData: boolean;
}

const total = (ticket: Ticket, status: StubStatus): number =>
  ticket.stubs.filter((stub) => stub.status === status).reduce((sum, stub) => sum + stub.amountNaira, 0);

const returnedCount = (ticket: Ticket): number =>
  ticket.stubs.filter((stub) => stub.status === 'returned').length;

/** Worked out from closed tickets only. A ticket is on time when no stub went back for lateness. */
export function shopRecord(tickets: Ticket[], shopId: string): ShopRecord {
  const closed = tickets.filter((ticket) => ticket.shopId === shopId && ticket.status === 'closed');
  const late = closed.filter((ticket) => outcomeOf(ticket) === 'late').length;
  return {
    finished: closed.length,
    onTime: closed.length - late,
    late,
    stubsReturned: closed.reduce((sum, ticket) => sum + returnedCount(ticket), 0),
  };
}

function outcomeOf(ticket: Ticket): 'on_time' | 'late' | null {
  if (ticket.status !== 'closed') return null;
  return ticket.stubs.some((stub) => stub.reason === 'late') ? 'late' : 'on_time';
}

export const earnedNaira = (tickets: Ticket[], shopId: string): number =>
  tickets.filter((ticket) => ticket.shopId === shopId).reduce((sum, ticket) => sum + total(ticket, 'paid'), 0);

function nextReturnAt(ticket: Ticket, nowMs: number): number | null {
  if (ticket.status !== 'running' || !ticket.clock) return null;
  const next = stubsDueBack(ticket.clock, nowMs) + 1;
  return next > STUBS_PER_TICKET ? null : returnTimeMs(ticket.clock, next);
}

export function ticketView(
  ticket: Ticket,
  shop: { name: string; trade: Trade; record: ShopRecord },
  viewer: Viewer,
  nowMs: number,
): TicketView {
  const { schedule, status } = ticket;
  const isShop = viewer.shopId === ticket.shopId;
  const isCustomer = ticket.customerId !== null && viewer.customerId === ticket.customerId;
  const demo = schedule.kind === 'demo';
  const waitingPeriodMs = demo ? DEMO_WAITING_PERIOD_MS : WAITING_PERIOD_MS;
  return {
    id: ticket.id,
    shop,
    job: ticket.job,
    customerName: ticket.customerName,
    feeNaira: ticket.feeNaira,
    stubNaira: ticket.feeNaira / STUBS_PER_TICKET,
    schedule,
    intervalMs: demo ? DEMO_INTERVAL_MS : INTERVAL_MS[schedule.interval],
    waitingPeriodMs,
    status,
    closeReason: ticket.closeReason,
    outcome: outcomeOf(ticket),
    failedLocks: ticket.failedLocks,
    stubs: ticket.stubs.map(({ number, amountNaira, status: stubStatus, reason, finishedAtMs }) => ({
      number,
      amountNaira,
      status: stubStatus,
      reason,
      finishedAtMs,
    })),
    stubsLocked: ticket.stubs.filter((stub) => stub.status === 'locked').length,
    returnedNaira: total(ticket, 'returned'),
    paidNaira: total(ticket, 'paid'),
    createdAtMs: ticket.createdAtMs,
    lockedAtMs: ticket.lockedAtMs,
    readyByMs: ticket.clock?.readyByMs ?? (schedule.kind === 'real' ? schedule.readyByMs : null),
    nextReturnAtMs: nextReturnAt(ticket, nowMs),
    readyAtMs: ticket.readyAtMs,
    waitingEndsAtMs:
      status === 'ready' && ticket.readyAtMs !== null ? ticket.readyAtMs + waitingPeriodMs : null,
    collectedAtMs: ticket.collectedAtMs,
    closedAtMs: ticket.closedAtMs,
    nowMs,
    viewer: { isShop, isCustomer, lockedElsewhere: ticket.customerId !== null && !isCustomer },
    can: {
      lock: status === 'open',
      ready: isShop && status === 'running',
      collected: isCustomer && (status === 'running' || status === 'ready'),
      notReady: isCustomer && status === 'ready',
    },
  };
}
