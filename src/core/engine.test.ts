import { describe, expect, it } from 'vitest';
import { countOf, createShopFloor } from '../../tests/shop-floor.ts';
import { FiberRefused, FiberUnreachable } from './ports.ts';
import type { FiberPort } from './ports.ts';

const SECOND = 1000;

describe('the whole journey', () => {
  it('locks five, returns two for lateness, pays three on collection', async () => {
    const floor = await createShopFloor();
    const { id } = await floor.demoTicket();
    await floor.engine.lockFee(id, floor.customer.id);
    await floor.pass(5 * SECOND);
    expect((await floor.engine.ticket(id)).status).toBe('running');
    expect(await floor.engine.purse(floor.customer.id)).toMatchObject({
      availableNaira: 15_000,
      lockedNaira: 5000,
    });

    await floor.pass(58 * SECOND); // ready-by 30 s after the lock, the second stub at 55 s
    expect(countOf(await floor.engine.ticket(id), 'returned')).toBe(2);
    expect(await floor.engine.purse(floor.customer.id)).toMatchObject({
      availableNaira: 17_000,
      lockedNaira: 3000,
    });

    await floor.engine.markCollected(id, floor.customer.id);
    await floor.pass(5 * SECOND);
    const ticket = await floor.engine.ticket(id);
    expect(ticket).toMatchObject({ status: 'closed', closeReason: 'collected' });
    expect(await floor.ends(ticket)).toEqual(['returned', 'returned', 'paid', 'paid', 'paid']);
    expect(await floor.engine.purse(floor.customer.id)).toEqual({
      startNaira: 20_000,
      availableNaira: 17_000,
      lockedNaira: 0,
      paidNaira: 3000,
    });
  });

  it('pays the shop after the waiting period if nobody comes', async () => {
    const floor = await createShopFloor();
    const { id } = await floor.demoTicket();
    await floor.engine.lockFee(id, floor.customer.id);
    await floor.pass(10 * SECOND);
    await floor.engine.markReady(id, floor.shop.id);
    await floor.pass(125 * SECOND);
    const ticket = await floor.engine.ticket(id);
    expect(ticket).toMatchObject({ status: 'closed', closeReason: 'waiting_over' });
    expect(countOf(ticket, 'paid')).toBe(5);
  });

  it('returns the overdue stubs at once when Ready was not true', async () => {
    const floor = await createShopFloor();
    const { id } = await floor.demoTicket();
    await floor.engine.lockFee(id, floor.customer.id);
    await floor.pass(10 * SECOND);
    await floor.engine.markReady(id, floor.shop.id);
    await floor.pass(60 * SECOND);
    expect(countOf(await floor.engine.ticket(id), 'returned')).toBe(0);
    await floor.engine.markNotReady(id, floor.customer.id);
    await floor.pass(2 * SECOND);
    expect(countOf(await floor.engine.ticket(id), 'returned')).toBe(2);
  });
});

describe('all or nothing at the start', () => {
  it.each([1, 2, 3, 4, 5])('gives everything back when stub %i is refused', async (failing) => {
    let sent = 0;
    const refuseOne = (port: FiberPort): FiberPort => ({
      ...port,
      async sendHold(paymentHash, limitMs) {
        sent += 1;
        if (sent === failing) throw new FiberRefused('Failed to build route');
        await port.sendHold(paymentHash, limitMs);
      },
    });
    const floor = await createShopFloor({ fiber: refuseOne });
    const { id } = await floor.demoTicket();
    await floor.engine.lockFee(id, floor.customer.id);
    await floor.pass(8 * SECOND);
    expect(await floor.engine.ticket(id)).toMatchObject({
      status: 'open',
      failedLocks: 1,
      customerId: null,
    });
    expect((await floor.engine.purse(floor.customer.id)).availableNaira).toBe(20_000);

    await floor.engine.lockFee(id, floor.customer.id);
    await floor.pass(5 * SECOND);
    expect((await floor.engine.ticket(id)).status).toBe('running');
  });
});

describe('when things overlap or go missing', () => {
  it('treats Collected at the very moment a stub falls due as one decision', async () => {
    const floor = await createShopFloor();
    const { id } = await floor.demoTicket();
    await floor.engine.lockFee(id, floor.customer.id);
    await floor.pass(5 * SECOND);
    floor.jumpTo((await floor.engine.ticket(id)).clock?.readyByMs ?? 0);
    await Promise.all([
      floor.engine.advanceAll(),
      floor.engine.markCollected(id, floor.customer.id),
      floor.engine.advanceAll(),
    ]);
    await floor.pass(5 * SECOND);
    const ticket = await floor.engine.ticket(id);
    expect([countOf(ticket, 'returned'), countOf(ticket, 'paid')]).toEqual([1, 4]);
  });

  it('keeps a decision and finishes it when the network comes back', async () => {
    let down = false;
    const flaky = (port: FiberPort): FiberPort => ({
      ...port,
      look: (hash) =>
        down ? Promise.reject(new FiberUnreachable('no answer')) : port.look(hash),
    });
    const floor = await createShopFloor({ fiber: flaky });
    const { id } = await floor.demoTicket();
    await floor.engine.lockFee(id, floor.customer.id);
    await floor.pass(5 * SECOND);
    down = true;
    await floor.pass(30 * SECOND);
    expect(countOf(await floor.engine.ticket(id), 'returning')).toBe(1);
    expect(floor.troubles.length).toBeGreaterThan(0);
    down = false;
    await floor.pass(2 * SECOND);
    expect(countOf(await floor.engine.ticket(id), 'returned')).toBe(1);
  });

  it('returns the other stubs even if the node refuses one', async () => {
    let refused = '';
    const stubborn = (port: FiberPort): FiberPort => ({
      ...port,
      giveBack: (hash) => {
        refused ||= hash;
        return hash === refused ? Promise.reject(new FiberRefused('no')) : port.giveBack(hash);
      },
    });
    const floor = await createShopFloor({ fiber: stubborn });
    const { id } = await floor.demoTicket();
    await floor.engine.lockFee(id, floor.customer.id);
    await floor.pass(70 * SECOND);
    const ticket = await floor.engine.ticket(id);
    expect([countOf(ticket, 'returning'), countOf(ticket, 'returned')]).toEqual([1, 1]);
  });

  it('records a stub the node gave back by itself, and never sends its secret', async () => {
    const released: string[] = [];
    let ended = '';
    const watched = (port: FiberPort): FiberPort => ({
      ...port,
      look: async (hash) =>
        hash === ended
          ? { state: 'returned', invoice: 'Received', payment: 'Failed' }
          : port.look(hash),
      release: async (hash, secret) => {
        released.push(hash);
        await port.release(hash, secret);
      },
    });
    const floor = await createShopFloor({ fiber: watched });
    const { id } = await floor.demoTicket();
    await floor.engine.lockFee(id, floor.customer.id);
    await floor.pass(5 * SECOND);
    ended = (await floor.engine.ticket(id)).stubs[4]?.paymentHash ?? '';
    await floor.engine.markCollected(id, floor.customer.id);
    await floor.pass(3 * SECOND);
    const ticket = await floor.engine.ticket(id);
    expect(ticket.stubs[4]).toMatchObject({ status: 'returned', reason: 'lock_ended' });
    expect(countOf(ticket, 'paid')).toBe(4);
    expect(released).not.toContain(ended);
  });
});

describe('who can do what', () => {
  it('lets only the browser that locked the fee confirm collection', async () => {
    const floor = await createShopFloor();
    const { id } = await floor.demoTicket();
    const stranger = (await floor.engine.createCustomer()).customer.id;
    await floor.engine.lockFee(id, floor.customer.id);
    await floor.pass(5 * SECOND);
    const elsewhere = { code: 'locked_elsewhere' };
    await expect(floor.engine.lockFee(id, stranger)).rejects.toMatchObject(elsewhere);
    await expect(floor.engine.markCollected(id, stranger)).rejects.toMatchObject(elsewhere);
    await expect(floor.engine.markReady(id, 'another-shop')).rejects.toMatchObject({
      code: 'not_your_ticket',
    });
    await floor.engine.markReady(id, floor.shop.id);
    await expect(floor.engine.markNotReady(id, stranger)).rejects.toMatchObject(elsewhere);
  });

  it('accepts a key only in full', async () => {
    const floor = await createShopFloor();
    expect(await floor.engine.whoHas('shop', floor.shopKey)).toBe(floor.shop.id);
    const wrongKeys = [
      null,
      '',
      floor.shop.id,
      `${floor.shop.id}.nope`,
      `${floor.shopKey}0`,
      floor.customerKey,
    ];
    for (const wrong of wrongKeys) expect(await floor.engine.whoHas('shop', wrong)).toBeNull();
  });

  it('will not let one purse lock more than it holds', async () => {
    const floor = await createShopFloor();
    const first = await floor.demoTicket(15_000);
    const second = await floor.demoTicket(15_000);
    const results = await Promise.allSettled([
      floor.engine.lockFee(first.id, floor.customer.id),
      floor.engine.lockFee(second.id, floor.customer.id),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
  });
});

describe('what a shop may enter', () => {
  const start = Date.parse('2026-12-17T09:00:00Z');
  const real = (daysAhead: number, interval: 'hour' | 'day') => ({
    job: 'Wedding outfit',
    feeNaira: 5000,
    schedule: { kind: 'real', readyByMs: start + daysAhead * 86_400_000, interval },
  });
  const demo = (job: string, feeNaira: number) => ({ job, feeNaira, schedule: { kind: 'demo' } });

  it.each([
    ['a fee that does not split evenly', demo('Suit', 4999), 'invalid_input'],
    ['a fee above the limit', demo('Suit', 20_500), 'invalid_input'],
    ['no job', demo('  ', 5000), 'invalid_input'],
    ['a time in the past', real(-1, 'hour'), 'ready_by_in_past'],
    ['a lock longer than 13 days', real(9, 'day'), 'lock_too_long'],
  ])('refuses %s', async (_name, input, code) => {
    const floor = await createShopFloor();
    await expect(floor.engine.createTicket(floor.shop.id, input)).rejects.toMatchObject({ code });
  });

  it('accepts the longest ticket the node can hold', async () => {
    const floor = await createShopFloor();
    const ticket = await floor.engine.createTicket(floor.shop.id, real(7.9, 'day'));
    expect(ticket.status).toBe('open');
  });
});
