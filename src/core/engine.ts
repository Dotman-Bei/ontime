import { MAX_WINDOW_MS, clockFor, lockTimes, windowMs } from './clock.ts';
import { Refusal } from './errors.ts';
import { parseShop, parseTicket } from './input.ts';
import { PURSE_START_NAIRA, nairaToShannons } from './money.ts';
import { FiberRefused, FiberUnreachable } from './ports.ts';
import type { ChannelLook, Exclusive, FiberPort, HoldLook, Now, TicketStore } from './ports.ts';
import {
  failLock,
  isBusy,
  isFinished,
  newTicket,
  pressCollected,
  pressNotReady,
  pressReady,
  settle,
  startLock,
  updateStub,
} from './rules.ts';
import { hashText, newSecret, randomId, randomKey } from './secrets.ts';
import { STUBS_PER_TICKET } from './types.ts';
import type { Customer, Shop, Stub, Ticket } from './types.ts';

/** The node allows 125 payments in flight on one channel. We stop a little earlier. */
const MAX_IN_FLIGHT = 120;

export interface EngineParts {
  store: TicketStore;
  fiber: FiberPort;
  exclusive: Exclusive;
  now: Now;
  /** Told about trouble while moving money. The work is tried again on the next round. */
  onTrouble?: (about: string, error: unknown) => void;
}

export interface PurseTotals {
  startNaira: number;
  availableNaira: number;
  lockedNaira: number;
  paidNaira: number;
}

export type Engine = ReturnType<typeof createEngine>;

const sumOf = (stubs: Stub[], statuses: Stub['status'][]): number =>
  stubs
    .filter((stub) => statuses.includes(stub.status))
    .reduce((total, stub) => total + stub.amountNaira, 0);

/** A purse is always worked out from tickets, so it can't drift from them. */
export function purseTotals(tickets: Ticket[], customerId: string): PurseTotals {
  const mine = tickets.filter((ticket) => ticket.customerId === customerId);
  const stubs = mine.flatMap((ticket) => ticket.stubs);
  const lockedNaira = sumOf(stubs, ['locking', 'locked', 'returning', 'paying']);
  const paidNaira = sumOf(stubs, ['paid']);
  const availableNaira = PURSE_START_NAIRA - lockedNaira - paidNaira;
  return { startNaira: PURSE_START_NAIRA, availableNaira, lockedNaira, paidNaira };
}

export function createEngine({ store, fiber, exclusive, now, onTrouble = () => {} }: EngineParts) {
  let channelReady = false;

  const onTicket = <T>(id: string, work: () => Promise<T>): Promise<T> =>
    exclusive(`ticket:${id}`, work);

  async function load(id: string): Promise<Ticket> {
    const ticket = await store.get('ticket', id);
    if (!ticket) throw new Refusal('ticket_not_found');
    return ticket;
  }

  async function save(before: Ticket, after: Ticket): Promise<Ticket> {
    if (after !== before) await store.put('ticket', after);
    return after;
  }

  /** Loads a ticket, brings it up to date, and applies one button press. */
  function press(id: string, change: (ticket: Ticket) => Ticket): Promise<Ticket> {
    return onTicket(id, async () => {
      const before = await load(id);
      return save(before, settle(change(settle(before, now())), now()));
    });
  }

  async function readChannel(): Promise<ChannelLook> {
    try {
      return await fiber.channel();
    } catch (error) {
      if (error instanceof FiberUnreachable) throw new Refusal('network_unreachable');
      throw error;
    }
  }

  function onlyLockingCustomer(ticket: Ticket, customerId: string): void {
    if (ticket.customerId === null) throw new Refusal('wrong_moment');
    if (ticket.customerId !== customerId) throw new Refusal('locked_elsewhere');
  }

  async function startHold(ticket: Ticket, stub: Stub, look: HoldLook): Promise<void> {
    const paymentHash = stub.paymentHash ?? '';
    const startedAtMs = ticket.lockStartedAtMs ?? now();
    const times = lockTimes(clockFor(ticket.schedule, startedAtMs), startedAtMs);
    if (look.state === 'absent') {
      const description = `OnTime ticket, stub ${stub.number} of ${STUBS_PER_TICKET}`;
      await fiber.createHold({ ...times, paymentHash, amountNaira: stub.amountNaira, description });
    }
    await fiber.sendHold(paymentHash, times.tlcExpiryLimitMs);
  }

  /**
   * Moves one stub one step. It looks before it acts, so doing it again after a crash is safe.
   * Returns what changed, 'lock_failed', or null when there is nothing new to record.
   */
  async function moveStub(ticket: Ticket, stub: Stub): Promise<Partial<Stub> | 'lock_failed' | null> {
    const paymentHash = stub.paymentHash ?? '';
    const look = await fiber.look(paymentHash);

    if (stub.status === 'locking') {
      if (look.state === 'locked') return { status: 'locked' };
      if (look.state === 'sending') return null;
      if (look.state !== 'absent' && look.state !== 'unsent') return 'lock_failed';
      try {
        await startHold(ticket, stub, look);
        return null;
      } catch (error) {
        if (error instanceof FiberRefused) return 'lock_failed';
        throw error;
      }
    }

    const finishedAtMs = now();
    switch (look.state) {
      case 'paid':
        return { status: 'paid', finishedAtMs };
      case 'returned':
      case 'absent':
        // A stub that was due to the shop but is already back: the node ended the lock by itself.
        return stub.status === 'paying'
          ? { status: 'returned', reason: 'lock_ended', finishedAtMs }
          : { status: 'returned', finishedAtMs };
      case 'going_back':
      case 'being_paid':
        return null;
      default:
        if (stub.status === 'returning') await fiber.giveBack(paymentHash);
        else await fiber.release(paymentHash, stub.secret ?? '');
        return null;
    }
  }

  /** The stubs with work to do. Locking goes one at a time; endings can overlap. */
  function stubsToMove(ticket: Ticket): Stub[] {
    if (ticket.status === 'locking') {
      return ticket.stubs.filter((stub) => stub.status === 'locking').slice(0, 1);
    }
    return ticket.stubs.filter((stub) => stub.status === 'returning' || stub.status === 'paying');
  }

  /** Applies the clock, then moves money as far as it will go now. True while money moves. */
  function advance(id: string): Promise<boolean> {
    return onTicket(id, async () => {
      const before = await load(id);
      let ticket = await save(before, settle(before, now()));
      for (let moved = true; moved; ) {
        moved = false;
        for (const stub of stubsToMove(ticket)) {
          let change: Partial<Stub> | 'lock_failed' | null;
          try {
            change = await moveStub(ticket, stub);
          } catch (error) {
            // One stub the node refuses must not hold up the others.
            if (!(error instanceof FiberRefused)) throw error;
            onTrouble(`ticket ${id}, stub ${stub.number}`, error);
            continue;
          }
          if (change === null) continue;
          const changed =
            change === 'lock_failed' ? failLock(ticket) : updateStub(ticket, stub.number, change);
          ticket = await save(ticket, settle(changed, now()));
          moved = true;
          break;
        }
      }
      return isBusy(ticket);
    });
  }

  return {
    async signUpShop(input: unknown): Promise<{ shop: Shop; shopKey: string }> {
      const { name, trade } = parseShop(input);
      const id = randomId();
      const key = randomKey();
      const shop: Shop = { id, keyHash: await hashText(key), name, trade, createdAtMs: now() };
      await store.put('shop', shop);
      return { shop, shopKey: `${id}.${key}` };
    },

    async createCustomer(): Promise<{ customer: Customer; customerKey: string }> {
      const id = randomId();
      const key = randomKey();
      const customer: Customer = { id, keyHash: await hashText(key), createdAtMs: now() };
      await store.put('customer', customer);
      return { customer, customerKey: `${id}.${key}` };
    },

    /** Finds who a key belongs to. A wrong key gives null, never a hint. */
    async whoHas(kind: 'shop' | 'customer', key: string | null): Promise<string | null> {
      const [id, secret] = (key ?? '').split('.');
      if (!id || !secret) return null;
      const record = await store.get(kind, id);
      return record && record.keyHash === (await hashText(secret)) ? record.id : null;
    },

    async createTicket(shopId: string, input: unknown): Promise<Ticket> {
      const ticket = newTicket(randomId(), shopId, parseTicket(input, now()), now());
      await store.put('ticket', ticket);
      return ticket;
    },

    /** The ticket as it stands now. Reading never moves money and never saves. */
    async ticket(id: string): Promise<Ticket> {
      return settle(await load(id), now());
    },

    async tickets(): Promise<Ticket[]> {
      return (await store.all('ticket')).map((ticket) => settle(ticket, now()));
    },

    shop: (id: string): Promise<Shop | null> => store.get('shop', id),

    async purse(customerId: string): Promise<PurseTotals> {
      return purseTotals(await store.all('ticket'), customerId);
    },

    channel: readChannel,

    look: (paymentHash: string): Promise<HoldLook> => fiber.look(paymentHash),

    lockFee(id: string, customerId: string): Promise<Ticket> {
      return onTicket(id, async () => {
        const ticket = settle(await load(id), now());
        if (ticket.status === 'expired') throw new Refusal('too_late_to_lock');
        if (ticket.status !== 'open') {
          const mine = ticket.customerId === customerId;
          throw new Refusal(mine ? 'wrong_moment' : 'locked_elsewhere');
        }
        if (windowMs(clockFor(ticket.schedule, now()), now()) > MAX_WINDOW_MS) {
          throw new Refusal('lock_too_long');
        }

        const channel = await readChannel();
        if (channel.state !== 'ready' || !channel.balances) throw new Refusal('channel_not_ready');
        const spendable = BigInt(channel.balances.customer.availableShannons);
        const hasRoom = channel.paymentsInFlight + STUBS_PER_TICKET <= MAX_IN_FLIGHT;
        if (!hasRoom || spendable < nairaToShannons(ticket.feeNaira)) throw new Refusal('channel_full');

        // One lock at a time per purse, so two tickets can't spend the same test money.
        return exclusive(`purse:${customerId}`, async () => {
          const purse = purseTotals(await store.all('ticket'), customerId);
          if (purse.availableNaira < ticket.feeNaira) throw new Refusal('purse_too_small');
          const secrets = await Promise.all(ticket.stubs.map(() => newSecret()));
          const locking = startLock(ticket, customerId, secrets, channel.balances, now());
          await store.put('ticket', locking);
          return locking;
        });
      });
    },

    markReady: (id: string, shopId: string): Promise<Ticket> =>
      press(id, (ticket) => {
        if (ticket.shopId !== shopId) throw new Refusal('not_your_ticket');
        return pressReady(ticket, now());
      }),

    markNotReady: (id: string, customerId: string): Promise<Ticket> =>
      press(id, (ticket) => {
        onlyLockingCustomer(ticket, customerId);
        return pressNotReady(ticket);
      }),

    markCollected: (id: string, customerId: string): Promise<Ticket> =>
      press(id, (ticket) => {
        onlyLockingCustomer(ticket, customerId);
        return pressCollected(ticket, now());
      }),

    advance,

    /** One round over every unfinished ticket. True if any money is still moving. */
    async advanceAll(): Promise<boolean> {
      if (!channelReady && (await store.all('shop')).length > 0) {
        try {
          channelReady = (await exclusive('channel', () => fiber.ensureChannel())) === 'ready';
        } catch (error) {
          onTrouble('channel', error);
        }
      }
      let busy = false;
      for (const ticket of await store.all('ticket')) {
        if (isFinished(ticket)) continue;
        try {
          if (await advance(ticket.id)) busy = true;
        } catch (error) {
          onTrouble(`ticket ${ticket.id}`, error);
        }
      }
      return busy;
    },
  };
}
