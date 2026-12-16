import { holdState } from '../core/hold-state.ts';
import type { KeyValue } from '../core/key-value.ts';
import { nairaToShannons } from '../core/money.ts';
import { FiberRefused } from '../core/ports.ts';
import type { ChannelState, FiberPort, Now } from '../core/ports.ts';
import { hashSecret } from '../core/secrets.ts';

/** Simulated payments. No node, no network, no money. It refuses what a real node refuses. */

interface SimulatedHold {
  amountNaira: number;
  invoice: 'Open' | 'Received' | 'Cancelled' | 'Paid';
  payment: 'Inflight' | 'Success' | 'Failed' | null;
  /** A change that has started and lands at `atMs`. */
  move: { to: 'locked' | 'returned' | 'paid'; atMs: number } | null;
}

export const SIMULATED_MS = { openChannel: 4000, lock: 500, giveBack: 700, pay: 500 } as const;
const SPENDABLE_SHANNONS = 40_000_000_000n; // 400 CKB, as in a real 500 CKB channel
const CHANNEL_KEY = 'fiber:channel';
const HOLD_PREFIX = 'fiber:hold:';

export function createSimulatedFiber(storage: KeyValue, now: Now): FiberPort {
  const write = (hash: string, hold: SimulatedHold): void =>
    storage.set(HOLD_PREFIX + hash, JSON.stringify(hold));

  function read(hash: string): SimulatedHold | null {
    const text = storage.get(HOLD_PREFIX + hash);
    if (text === null) return null;
    const hold = JSON.parse(text) as SimulatedHold;
    if (!hold.move || now() < hold.move.atMs) return hold;
    const landed: SimulatedHold = { ...hold, move: null };
    if (hold.move.to === 'locked') landed.invoice = 'Received';
    if (hold.move.to === 'returned') landed.payment = 'Failed';
    if (hold.move.to === 'paid') Object.assign(landed, { invoice: 'Paid', payment: 'Success' });
    write(hash, landed);
    return landed;
  }

  function need(hash: string): SimulatedHold {
    const hold = read(hash);
    if (!hold) throw new FiberRefused('invoice not found');
    return hold;
  }

  function channelState(): ChannelState {
    const openedAt = storage.get(CHANNEL_KEY);
    if (openedAt === null) return 'none';
    return now() - Number(openedAt) >= SIMULATED_MS.openChannel ? 'ready' : 'opening';
  }

  function totals() {
    const holds = storage
      .keys()
      .filter((key) => key.startsWith(HOLD_PREFIX))
      .flatMap((key) => read(key.slice(HOLD_PREFIX.length)) ?? []);
    const sum = (payment: SimulatedHold['payment']): bigint =>
      holds
        .filter((hold) => hold.payment === payment)
        .reduce((total, hold) => total + nairaToShannons(hold.amountNaira), 0n);
    return { inFlight: holds.filter((hold) => hold.payment === 'Inflight').length, locked: sum('Inflight'), paid: sum('Success') };
  }

  return {
    kind: 'simulated',

    async ensureChannel() {
      if (storage.get(CHANNEL_KEY) === null) storage.set(CHANNEL_KEY, String(now()));
      return channelState();
    },

    async channel() {
      const state = channelState();
      const { inFlight, locked, paid } = totals();
      const available = SPENDABLE_SHANNONS - locked - paid;
      return {
        state,
        paymentsInFlight: inFlight,
        balances:
          state === 'ready'
            ? {
                customer: { availableShannons: String(available), lockedShannons: String(locked) },
                shop: { availableShannons: String(paid), lockedShannons: '0' },
              }
            : null,
      };
    },

    async createHold(hold) {
      if (read(hold.paymentHash)) throw new FiberRefused('invoice already exists');
      write(hold.paymentHash, { amountNaira: hold.amountNaira, invoice: 'Open', payment: null, move: null });
    },

    async sendHold(paymentHash) {
      const hold = need(paymentHash);
      if (hold.payment === 'Inflight' || hold.payment === 'Success') {
        throw new FiberRefused('payment session already exists');
      }
      const { locked, paid } = totals();
      const enough = SPENDABLE_SHANNONS - locked - paid >= nairaToShannons(hold.amountNaira);
      if (channelState() !== 'ready' || hold.invoice !== 'Open' || !enough) {
        write(paymentHash, { ...hold, payment: 'Failed' });
        return;
      }
      const move = { to: 'locked' as const, atMs: now() + SIMULATED_MS.lock };
      write(paymentHash, { ...hold, payment: 'Inflight', move });
    },

    async look(paymentHash) {
      const hold = read(paymentHash);
      const invoice = hold?.invoice ?? null;
      const payment = hold?.payment ?? null;
      return { state: holdState(invoice, payment), invoice, payment };
    },

    async release(paymentHash, secret) {
      if ((await hashSecret(secret)) !== paymentHash) throw new FiberRefused('hash mismatch');
      const hold = need(paymentHash);
      if (hold.invoice !== 'Received') throw new FiberRefused(`invoice is ${hold.invoice}`);
      if (hold.move || hold.payment !== 'Inflight') return;
      write(paymentHash, { ...hold, move: { to: 'paid', atMs: now() + SIMULATED_MS.pay } });
    },

    async giveBack(paymentHash) {
      const hold = need(paymentHash);
      if (hold.invoice === 'Paid' || hold.invoice === 'Cancelled') {
        throw new FiberRefused(`invoice is ${hold.invoice}`);
      }
      if (hold.move?.to === 'paid') throw new FiberRefused('payment preimage already exists');
      const move =
        hold.payment === 'Inflight'
          ? { to: 'returned' as const, atMs: now() + SIMULATED_MS.giveBack }
          : null;
      write(paymentHash, { ...hold, invoice: 'Cancelled', move });
    },
  };
}
