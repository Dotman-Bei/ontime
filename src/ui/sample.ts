import { DEMO_SHOP, DEMO_TICKET } from '../client/demo.ts';
import { STUBS_PER_TICKET } from '../core/types.ts';
import type { StubStatus } from '../core/types.ts';
import type { TicketView } from '../core/views.ts';

/** A picture of a ticket for pages that explain. It is never saved and nothing on it can be tapped. */
export function sampleTicket(
  stubs: readonly StubStatus[] = Array.from({ length: STUBS_PER_TICKET }, () => 'unlocked' as const),
  change: Partial<TicketView> = {},
): TicketView {
  const stubNaira = DEMO_TICKET.feeNaira / STUBS_PER_TICKET;
  const count = (status: StubStatus): number => stubs.filter((each) => each === status).length;
  return {
    id: 'sample',
    shop: { ...DEMO_SHOP, record: { finished: 0, onTime: 0, late: 0, stubsReturned: 0 } },
    ...DEMO_TICKET,
    stubNaira,
    intervalMs: 0,
    waitingPeriodMs: 0,
    status: 'open',
    closeReason: null,
    outcome: null,
    failedLocks: 0,
    stubs: stubs.map((status, index) => ({
      number: index + 1,
      amountNaira: stubNaira,
      status,
      reason: null,
      finishedAtMs: null,
    })),
    stubsLocked: count('locked'),
    returnedNaira: count('returned') * stubNaira,
    paidNaira: count('paid') * stubNaira,
    createdAtMs: 0,
    lockedAtMs: null,
    readyByMs: null,
    nextReturnAtMs: null,
    readyAtMs: null,
    waitingEndsAtMs: null,
    collectedAtMs: null,
    closedAtMs: null,
    nowMs: 0,
    viewer: { isShop: false, isCustomer: false, lockedElsewhere: false },
    can: { lock: false, ready: false, collected: false, notReady: false },
    ...change,
  };
}
