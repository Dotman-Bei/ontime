import { expect, it } from 'vitest';
import { createShopFloor } from '../../tests/shop-floor.ts';
import { nairaToShannons } from './money.ts';
import type { FiberPort, TicketStore } from './ports.ts';

const SECOND = 1000;

/** Dies on one call to the store or to Fiber, either before it or just after it took effect. */
function dieOnCall(fatal: number, when: 'before' | 'after') {
  let calls = 0;
  const guard =
    <A extends unknown[], T>(call: (...args: A) => Promise<T>) =>
    async (...args: A): Promise<T> => {
      calls += 1;
      if (calls > fatal || (calls === fatal && when === 'before')) throw new Error('dead');
      const result = await call(...args);
      if (calls === fatal) throw new Error('dead');
      return result;
    };
  return {
    died: () => calls >= fatal,
    fiber: (port: FiberPort): FiberPort => ({
      ...port,
      createHold: guard(port.createHold),
      sendHold: guard(port.sendHold),
      look: guard(port.look),
      release: guard(port.release),
      giveBack: guard(port.giveBack),
    }),
    store: (store: TicketStore): TicketStore => ({
      ...store,
      put: guard(store.put) as TicketStore['put'],
    }),
  };
}

it.each(['before', 'after'] as const)(
  'ends every stub exactly once after a crash %s any single call',
  async (when) => {
    let fatal = 0;
    let died = true;
    while (died) {
      fatal += 1;
      const death = dieOnCall(fatal, when);
      const floor = await createShopFloor(death);
      const { id } = await floor.demoTicket();
      await floor.engine.lockFee(id, floor.customer.id).catch(() => undefined);
      await floor.pass(62 * SECOND);
      await floor.engine.markCollected(id, floor.customer.id).catch(() => undefined);
      await floor.pass(3 * SECOND);
      died = death.died();

      // Restart over the same data. Whatever was left undone has to finish.
      await floor.pass(400 * SECOND, floor.healthy);
      const ticket = await floor.healthy.ticket(id);
      const purse = await floor.healthy.purse(floor.customer.id);
      const { balances } = await floor.fiber.channel();
      expect(['closed', 'open'], `call ${fatal}`).toContain(ticket.status);
      expect(purse.lockedNaira, `call ${fatal}`).toBe(0);
      expect(balances?.customer.lockedShannons, `call ${fatal}`).toBe('0');
      expect(balances?.shop.availableShannons, `call ${fatal}`).toBe(
        String(nairaToShannons(purse.paidNaira)),
      );
      if (ticket.status === 'closed') {
        expect(await floor.ends(ticket)).toEqual(ticket.stubs.map((stub) => stub.status));
      }
    }
    expect(fatal).toBeGreaterThan(40);
  },
  60_000,
);
