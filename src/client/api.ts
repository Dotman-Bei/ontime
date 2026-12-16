import { createDesk } from '../core/desk.ts';
import type { Desk, Keys } from '../core/desk.ts';
import { createEngine } from '../core/engine.ts';
import { Refusal } from '../core/errors.ts';
import { createKeyValueStore } from '../core/key-value.ts';
import type { KeyValue } from '../core/key-value.ts';
import { createMutex } from '../core/mutex.ts';
import { createRunner } from '../core/runner.ts';
import type { NewTicketInput, Trade } from '../core/types.ts';
import type { ModeView, ProofView, PurseView, ShopView, TicketView } from '../core/views.ts';
import { createSimulatedFiber } from '../sim/simulated-fiber.ts';
import { createBrowserExclusive, openBrowserStorage } from './browser.ts';
import type { BrowserStorage } from './browser.ts';
import { createHttpDesk } from './http-desk.ts';

/** Everything a page can ask for. It is the same whether payments are real or simulated. */
export interface OnTimeApi {
  mode(): Promise<ModeView>;
  signUpShop(input: { name: string; trade: Trade }): Promise<ShopView>;
  /** This browser's shop, or null if it has none. */
  shop(): Promise<ShopView | null>;
  createTicket(input: NewTicketInput): Promise<TicketView>;
  ticket(id: string): Promise<TicketView>;
  /** This browser's purse. The first call creates it. */
  purse(): Promise<PurseView>;
  lock(id: string): Promise<TicketView>;
  ready(id: string): Promise<TicketView>;
  collected(id: string): Promise<TicketView>;
  notReady(id: string): Promise<TicketView>;
  proof(id: string): Promise<ProofView>;
}

const isCode = (error: unknown, code: string): boolean => error instanceof Refusal && error.code === code;

/** Puts this browser's two keys in front of a desk. The keys never reach a page. */
export function createApi(desk: Desk, mode: () => Promise<ModeView>, storage: KeyValue): OnTimeApi {
  const keys = (): Keys => ({
    shopKey: storage.get('shop-key') || null,
    customerKey: storage.get('customer-key') || null,
  });
  let makingPurse: Promise<void> | null = null;

  function makePurse(): Promise<void> {
    makingPurse ??= desk
      .createPurse()
      .then(({ customerKey }) => storage.set('customer-key', customerKey))
      .finally(() => (makingPurse = null));
    return makingPurse;
  }

  /** Runs customer work, making a purse first if this browser has none or its key is unknown. */
  async function asCustomer<T>(work: (keys: Keys) => Promise<T>): Promise<T> {
    if (!keys().customerKey) await makePurse();
    try {
      return await work(keys());
    } catch (error) {
      if (!isCode(error, 'needs_purse')) throw error;
      await makePurse();
      return work(keys());
    }
  }

  return {
    mode,
    async signUpShop(input) {
      const { shopKey } = await desk.signUpShop(input);
      storage.set('shop-key', shopKey);
      return desk.shop(keys());
    },
    async shop() {
      if (!keys().shopKey) return null;
      try {
        return await desk.shop(keys());
      } catch (error) {
        if (isCode(error, 'needs_shop')) return null;
        throw error;
      }
    },
    createTicket: (input) => desk.createTicket(input, keys()),
    ticket: (id) => desk.ticket(id, keys()),
    purse: () => asCustomer((mine) => desk.purse(mine)),
    lock: (id) => asCustomer((mine) => desk.lock(id, mine)),
    ready: (id) => desk.ready(id, keys()),
    collected: (id) => desk.collected(id, keys()),
    notReady: (id) => desk.notReady(id, keys()),
    proof: (id) => desk.proof(id, keys()),
  };
}

export const createBackendApi = (base: string, browser: BrowserStorage = openBrowserStorage()): OnTimeApi => {
  const desk = createHttpDesk(base);
  return createApi(desk, desk.mode, browser.storage);
};

/** The public site: the whole engine, with simulated payments, inside this browser. */
export function createInBrowserApi(
  browser: BrowserStorage = openBrowserStorage(),
  now: () => number = Date.now,
): OnTimeApi & { stop(): Promise<void> } {
  const { storage, keepsData } = browser;
  const engine = createEngine({
    store: createKeyValueStore(storage),
    fiber: createSimulatedFiber(storage, now),
    // With storage blocked the browser blocks its locks too, and nothing is shared between tabs anyway.
    exclusive: keepsData ? createBrowserExclusive() : createMutex(),
    now,
  });
  const runner = createRunner(engine);
  const desk = createDesk(engine, 'simulated', now);
  const mode: ModeView = { payments: 'simulated', runsIn: 'browser', keepsData };
  const api = createApi(desk, () => Promise.resolve(mode), storage);
  const poked =
    <A extends unknown[], T>(call: (...args: A) => Promise<T>) =>
    async (...args: A): Promise<T> => {
      const result = await call(...args);
      runner.poke();
      return result;
    };
  runner.start();
  return {
    ...api,
    signUpShop: poked(api.signUpShop),
    lock: poked(api.lock),
    ready: poked(api.ready),
    collected: poked(api.collected),
    notReady: poked(api.notReady),
    stop: runner.stop,
  };
}

/** Chosen when the site is built: a backend address means real payments are possible. */
export const createOnTimeApi = (backend: string = __ONTIME_BACKEND__): OnTimeApi =>
  backend ? createBackendApi(backend) : createInBrowserApi();
