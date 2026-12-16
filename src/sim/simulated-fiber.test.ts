import { describe, expect, it } from 'vitest';
import { createMemoryKeyValue } from '../core/key-value.ts';
import { newSecret } from '../core/secrets.ts';
import { SIMULATED_MS, createSimulatedFiber } from './simulated-fiber.ts';

const times = { finalExpiryDeltaMs: 9_600_000, tlcExpiryLimitMs: 31_200_000 };

async function open() {
  let nowMs = 0;
  const storage = createMemoryKeyValue();
  const fiber = createSimulatedFiber(storage, () => nowMs);
  await fiber.ensureChannel();
  nowMs += SIMULATED_MS.openChannel;
  const hold = async (amountNaira = 1000) => {
    const pair = await newSecret();
    await fiber.createHold({ ...times, paymentHash: pair.paymentHash, amountNaira, description: 'stub' });
    return pair;
  };
  return { fiber, storage, hold, wait: (ms: number) => void (nowMs += ms), now: () => nowMs };
}

describe('simulated Fiber', () => {
  it('says it is simulated, and takes time to open its channel', async () => {
    const fiber = createSimulatedFiber(createMemoryKeyValue(), () => 0);
    expect(fiber.kind).toBe('simulated');
    expect((await fiber.channel()).state).toBe('none');
    expect(await fiber.ensureChannel()).toBe('opening');
  });

  it('locks, returns and pays, and the balances follow', async () => {
    const { fiber, hold, wait } = await open();
    const [back, paid] = [await hold(), await hold()];
    for (const { paymentHash } of [back, paid]) await fiber.sendHold(paymentHash, times.tlcExpiryLimitMs);
    expect((await fiber.look(back.paymentHash)).state).toBe('sending');
    wait(SIMULATED_MS.lock);
    expect((await fiber.look(back.paymentHash)).state).toBe('locked');
    expect((await fiber.channel()).balances?.customer.lockedShannons).toBe('400000000');

    await fiber.giveBack(back.paymentHash);
    await fiber.release(paid.paymentHash, paid.secret);
    expect((await fiber.look(back.paymentHash)).state).toBe('going_back');
    wait(SIMULATED_MS.giveBack);
    expect((await fiber.look(back.paymentHash)).state).toBe('returned');
    expect((await fiber.look(paid.paymentHash)).state).toBe('paid');
    expect((await fiber.channel()).balances).toEqual({
      customer: { availableShannons: '39800000000', lockedShannons: '0' },
      shop: { availableShannons: '200000000', lockedShannons: '0' },
    });
  });

  it('refuses what a real node refuses', async () => {
    const { fiber, hold, wait } = await open();
    const [one, two, three] = [await hold(), await hold(), await hold()];
    await expect(fiber.release(one.paymentHash, one.secret)).rejects.toThrow('Open');
    for (const { paymentHash } of [one, two, three]) await fiber.sendHold(paymentHash, times.tlcExpiryLimitMs);
    wait(SIMULATED_MS.lock);
    await expect(fiber.release(one.paymentHash, two.secret)).rejects.toThrow('hash mismatch');
    await fiber.release(one.paymentHash, one.secret);
    await expect(fiber.giveBack(one.paymentHash)).rejects.toThrow('preimage');
    await fiber.giveBack(two.paymentHash);
    await expect(fiber.release(two.paymentHash, two.secret)).rejects.toThrow('Cancelled');
    await expect(fiber.giveBack(two.paymentHash)).rejects.toThrow('Cancelled');
    await expect(fiber.sendHold(three.paymentHash, times.tlcExpiryLimitMs)).rejects.toThrow('already exists');
  });

  it('fails a payment it has no room for, and remembers everything after a reload', async () => {
    const { fiber, storage, hold, now } = await open();
    const big = await hold(250_000);
    await fiber.sendHold(big.paymentHash, times.tlcExpiryLimitMs);
    const reloaded = createSimulatedFiber(storage, now);
    expect(await reloaded.look(big.paymentHash)).toEqual({ state: 'returned', invoice: 'Open', payment: 'Failed' });
  });
});
