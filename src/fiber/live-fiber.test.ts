import { afterEach, describe, expect, it } from 'vitest';
import { startFakeNodes } from '../../tests/fake-fiber-nodes.ts';
import type { FakeNodesOptions } from '../../tests/fake-fiber-nodes.ts';
import { holdState } from '../core/hold-state.ts';
import { newSecret } from '../core/secrets.ts';
import { createLiveFiber } from './live-fiber.ts';

const HOUR = 3_600_000;
const times = { finalExpiryDeltaMs: 3 * HOUR, tlcExpiryLimitMs: 9 * HOUR };
const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
});

async function open(options: FakeNodesOptions = { channel: 'ready' }) {
  const nodes = await startFakeNodes(options);
  stops.push(nodes.stop);
  const settings = {
    customerUrl: nodes.customerUrl,
    shopUrl: nodes.shopUrl,
    shopPeer: '/ip4/127.0.0.1/tcp/8238',
  };
  const fiber = createLiveFiber(settings);
  const lock = async () => {
    const pair = await newSecret();
    const { paymentHash } = pair;
    await fiber.createHold({ ...times, paymentHash, amountNaira: 1000, description: 'stub' });
    await fiber.sendHold(paymentHash, times.tlcExpiryLimitMs);
    return pair;
  };
  const called = (method: string) => nodes.calls.filter((call) => call.method === method);
  return { nodes, fiber, lock, called };
}

describe('holdState', () => {
  it.each([
    [null, null, 'absent'],
    ['Open', null, 'unsent'],
    ['Open', 'Inflight', 'sending'],
    ['Received', 'Inflight', 'locked'],
    ['Cancelled', 'Inflight', 'going_back'],
    ['Cancelled', 'Failed', 'returned'],
    ['Cancelled', null, 'returned'],
    ['Received', 'Failed', 'returned'],
    ['Paid', 'Inflight', 'being_paid'],
    ['Paid', 'Success', 'paid'],
  ])('invoice %s with payment %s is %s', (invoice, payment, state) => {
    expect(holdState(invoice, payment)).toBe(state);
  });
});

describe('the channel', () => {
  it('connects, opens one 500 CKB channel, and asks only once', async () => {
    const { fiber, called } = await open({});
    expect((await fiber.channel()).state).toBe('none');
    for (let round = 0; round < 4; round += 1) await fiber.ensureChannel();
    expect(await fiber.ensureChannel()).toBe('ready');
    expect(called('open_channel').map((call) => call.params['funding_amount'])).toEqual(['0xba43b7400']);
  });

  it('reuses a ready channel and takes locked money off what is available', async () => {
    const { fiber, lock, called } = await open();
    expect(await fiber.ensureChannel()).toBe('ready');
    await lock();
    expect(called('open_channel')).toEqual([]);
    expect(await fiber.channel()).toEqual({
      state: 'ready',
      paymentsInFlight: 1,
      balances: {
        customer: { availableShannons: '39800000000', lockedShannons: '200000000' },
        shop: { availableShannons: '0', lockedShannons: '0' },
      },
    });
  });
});

describe('one stub', () => {
  it('is asked for as a SHA-256 hold invoice without its secret', async () => {
    const { lock, called } = await open();
    const { secret, paymentHash } = await lock();
    expect(called('new_invoice')[0]).toMatchObject({
      node: 'shop',
      params: {
        amount: '0xbebc200',
        currency: 'Fibt',
        payment_hash: paymentHash,
        hash_algorithm: 'sha256',
        final_expiry_delta: '0xa4cb80',
        expiry: '0x258',
      },
    });
    expect(called('send_payment')[0]).toMatchObject({
      node: 'customer',
      params: { tlc_expiry_limit: '0x1ee6280' },
    });
    expect(JSON.stringify(called('new_invoice'))).not.toContain(secret.slice(2));
  });

  it('goes back when cancelled and is paid when released', async () => {
    const { fiber, lock } = await open();
    const [back, paid] = [await lock(), await lock()];
    expect((await fiber.look(back.paymentHash)).state).toBe('locked');
    await fiber.giveBack(back.paymentHash);
    await fiber.release(paid.paymentHash, paid.secret);
    expect(await fiber.look(back.paymentHash)).toEqual({
      state: 'returned',
      invoice: 'Cancelled',
      payment: 'Failed',
    });
    expect((await fiber.look(paid.paymentHash)).state).toBe('paid');
    await expect(fiber.giveBack(paid.paymentHash)).rejects.toThrow('already paid');
  });

  it('counts as returned when the node ended the lock, although the invoice says Received', async () => {
    const { nodes, fiber, lock } = await open();
    const { paymentHash } = await lock();
    nodes.endLock(paymentHash);
    expect(await fiber.look(paymentHash)).toMatchObject({ state: 'returned', invoice: 'Received' });
  });
});

describe('errors', () => {
  it('tells a refusal from silence', async () => {
    const { nodes, fiber, lock } = await open({ channel: 'ready', refusePaymentNumber: 1 });
    await expect(lock()).rejects.toMatchObject({ name: 'FiberRefused' });
    await nodes.stop();
    stops.length = 0;
    await expect(fiber.channel()).rejects.toMatchObject({ name: 'FiberUnreachable' });
  });
});
