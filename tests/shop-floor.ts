import { createEngine } from '../src/core/engine.ts';
import { createKeyValueStore, createMemoryKeyValue } from '../src/core/key-value.ts';
import { createMutex } from '../src/core/mutex.ts';
import type { FiberPort, HoldState, TicketStore } from '../src/core/ports.ts';
import type { StubStatus, Ticket } from '../src/core/types.ts';
import { createSimulatedFiber } from '../src/sim/simulated-fiber.ts';

export interface Wraps {
  fiber?: (port: FiberPort) => FiberPort;
  store?: (store: TicketStore) => TicketStore;
}

/** A whole simulated shop for tests, with a clock the test moves by hand. */
export async function createShopFloor(wrap: Wraps = {}) {
  let nowMs = Date.parse('2026-12-17T09:00:00Z');
  const now = () => nowMs;
  const storage = createMemoryKeyValue();
  const fiber = createSimulatedFiber(storage, now);
  const store = createKeyValueStore(storage);
  const troubles: unknown[] = [];

  const build = (useFiber: FiberPort, useStore: TicketStore) =>
    createEngine({
      store: useStore,
      fiber: useFiber,
      exclusive: createMutex(),
      now,
      onTrouble: (_about, error) => troubles.push(error),
    });

  /** The engine under test. `healthy` is a fresh one over the same data, as after a restart. */
  const engine = build(wrap.fiber?.(fiber) ?? fiber, wrap.store?.(store) ?? store);
  const healthy = build(fiber, store);

  /** Moves time on in quarter-second rounds, as the loop would. */
  async function pass(ms: number, using = engine): Promise<void> {
    const until = nowMs + ms;
    await using.advanceAll();
    while (nowMs < until) {
      nowMs = Math.min(until, nowMs + 250);
      await using.advanceAll();
    }
  }

  const { shop, shopKey } = await healthy.signUpShop({ name: 'Bimbo Laundry', trade: 'laundry' });
  const { customer, customerKey } = await healthy.createCustomer();
  await pass(4000, healthy);

  return {
    engine,
    healthy,
    pass,
    now,
    jumpTo: (ms: number) => void (nowMs = ms),
    troubles,
    fiber,
    store,
    shop,
    shopKey,
    customer,
    customerKey,
    demoTicket: (feeNaira = 5000) =>
      healthy.createTicket(shop.id, { job: 'Bag of laundry', feeNaira, schedule: { kind: 'demo' } }),
    /** What the payment network says happened to each stub. */
    ends: (ticket: Ticket): Promise<HoldState[]> =>
      Promise.all(ticket.stubs.map(async (stub) => (await fiber.look(stub.paymentHash ?? '')).state)),
  };
}

export const countOf = (ticket: Ticket, status: StubStatus): number =>
  ticket.stubs.filter((stub) => stub.status === status).length;
