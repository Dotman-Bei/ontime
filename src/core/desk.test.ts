import { describe, expect, it } from 'vitest';
import { createShopFloor } from '../../tests/shop-floor.ts';
import { createDesk } from './desk.ts';

const SECOND = 1000;

async function openDesk() {
  const floor = await createShopFloor();
  const desk = createDesk(floor.engine, 'simulated', floor.now);
  const shop = { shopKey: floor.shopKey, customerKey: null };
  const customer = { shopKey: null, customerKey: floor.customerKey };
  const stranger = { shopKey: null, customerKey: (await desk.createPurse()).customerKey };
  const { id } = await desk.createTicket(
    { job: 'Bag of laundry', feeNaira: 5000, schedule: { kind: 'demo' } },
    shop,
  );
  return { floor, desk, shop, customer, stranger, id };
}

describe('what each person sees', () => {
  it('offers each side only the buttons it can use', async () => {
    const { floor, desk, shop, customer, stranger, id } = await openDesk();
    expect((await desk.ticket(id, customer)).can).toMatchObject({ lock: true, collected: false });
    await desk.lock(id, customer);
    await floor.pass(5 * SECOND);
    expect((await desk.ticket(id, shop)).can).toEqual({
      lock: false,
      ready: true,
      collected: false,
      notReady: false,
    });
    expect((await desk.ticket(id, customer)).can.collected).toBe(true);
    const outside = await desk.ticket(id, stranger);
    expect(outside.viewer.lockedElsewhere).toBe(true);
    expect(Object.values(outside.can)).toEqual([false, false, false, false]);
  });

  it('counts down to the next return, and stops at Ready', async () => {
    const { floor, desk, shop, customer, id } = await openDesk();
    await desk.lock(id, customer);
    await floor.pass(5 * SECOND);
    const running = await desk.ticket(id, customer);
    expect(running.nextReturnAtMs).toBe(running.readyByMs);
    await floor.pass(30 * SECOND);
    const late = await desk.ticket(id, customer);
    expect(late.nextReturnAtMs).toBe((late.readyByMs ?? 0) + 25 * SECOND);
    const ready = await desk.ready(id, shop);
    expect(ready.nextReturnAtMs).toBeNull();
    expect(ready.waitingEndsAtMs).toBe(floor.now() + 120 * SECOND);
  });

  it('builds the shop record and earnings from finished tickets', async () => {
    const { floor, desk, shop, customer, id } = await openDesk();
    expect((await desk.shop(shop)).record).toEqual({ finished: 0, onTime: 0, late: 0, stubsReturned: 0 });
    await desk.lock(id, customer);
    await floor.pass(40 * SECOND);
    await desk.collected(id, customer);
    await floor.pass(3 * SECOND);
    expect(await desk.shop(shop)).toMatchObject({
      channel: 'ready',
      earnedNaira: 4000,
      record: { finished: 1, onTime: 0, late: 1, stubsReturned: 1 },
    });
    expect((await desk.ticket(id, customer)).outcome).toBe('late');
  });
});

describe('what nobody may see', () => {
  it('never shows a release secret or a key', async () => {
    const { floor, desk, shop, customer, id } = await openDesk();
    await desk.lock(id, customer);
    await floor.pass(5 * SECOND);
    const secrets = (await floor.engine.ticket(id)).stubs.map((stub) => stub.secret ?? '');
    expect(new Set(secrets).size).toBe(5);
    const seen = JSON.stringify([
      await desk.ticket(id, customer),
      await desk.shop(shop),
      await desk.proof(id, customer),
      await desk.purse(customer),
    ]);
    for (const secret of secrets) expect(seen).not.toContain(secret.slice(2));
    expect(seen).not.toContain('keyHash');
  });

  it('shows Fiber details only to the two sides of the ticket', async () => {
    const { floor, desk, shop, customer, stranger, id } = await openDesk();
    await desk.lock(id, customer);
    await floor.pass(5 * SECOND);
    const proof = await desk.proof(id, shop);
    expect(proof.stubs[0]).toMatchObject({ number: 1, invoice: 'Received', payment: 'Inflight' });
    expect(proof.before?.customer.lockedShannons).toBe('0');
    expect(proof.now?.customer.lockedShannons).toBe('1000000000');
    await expect(desk.proof(id, stranger)).rejects.toMatchObject({ code: 'not_your_ticket' });
  });

  it('refuses without the right key', async () => {
    const { desk, customer, shop, id } = await openDesk();
    await expect(desk.shop(customer)).rejects.toMatchObject({ code: 'needs_shop' });
    await expect(desk.lock(id, shop)).rejects.toMatchObject({ code: 'needs_purse' });
    await expect(desk.ticket('nope', customer)).rejects.toMatchObject({ code: 'ticket_not_found' });
  });
});
