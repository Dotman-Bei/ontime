import type { Engine } from './engine.ts';
import { Refusal } from './errors.ts';
import { earnedNaira, shopRecord, ticketView } from './views.ts';
import type { ProofView, PurseView, ShopView, TicketView } from './views.ts';

/** The keys a browser holds. The same two are used by the backend and by the in-browser version. */
export interface Keys {
  shopKey: string | null;
  customerKey: string | null;
}

/** The same front desk is offered by the engine itself and, over HTTP, by the backend's client. */
export interface Desk {
  signUpShop(input: unknown): Promise<{ shopKey: string }>;
  createPurse(): Promise<{ customerKey: string }>;
  shop(keys: Keys): Promise<ShopView>;
  createTicket(input: unknown, keys: Keys): Promise<TicketView>;
  ticket(ticketId: string, keys: Keys): Promise<TicketView>;
  purse(keys: Keys): Promise<PurseView>;
  lock(ticketId: string, keys: Keys): Promise<TicketView>;
  ready(ticketId: string, keys: Keys): Promise<TicketView>;
  collected(ticketId: string, keys: Keys): Promise<TicketView>;
  notReady(ticketId: string, keys: Keys): Promise<TicketView>;
  proof(ticketId: string, keys: Keys): Promise<ProofView>;
}

/** What people can do, as one front desk: checks the keys, asks the engine, answers with views. */
export function createDesk(engine: Engine, payments: 'live' | 'simulated', now: () => number): Desk {
  const shopOf = async (keys: Keys): Promise<string> => {
    const id = await engine.whoHas('shop', keys.shopKey);
    if (!id) throw new Refusal('needs_shop');
    return id;
  };
  const customerOf = async (keys: Keys): Promise<string> => {
    const id = await engine.whoHas('customer', keys.customerKey);
    if (!id) throw new Refusal('needs_purse');
    return id;
  };

  async function show(ticketId: string, keys: Keys): Promise<TicketView> {
    const tickets = await engine.tickets();
    const ticket = tickets.find((candidate) => candidate.id === ticketId);
    const shop = ticket && (await engine.shop(ticket.shopId));
    if (!ticket || !shop) throw new Refusal('ticket_not_found');
    const viewer = {
      shopId: await engine.whoHas('shop', keys.shopKey),
      customerId: await engine.whoHas('customer', keys.customerKey),
    };
    const record = shopRecord(tickets, shop.id);
    return ticketView(ticket, { name: shop.name, trade: shop.trade, record }, viewer, now());
  }

  return {
    async signUpShop(input) {
      const { shopKey } = await engine.signUpShop(input);
      return { shopKey };
    },

    async createPurse() {
      const { customerKey } = await engine.createCustomer();
      return { customerKey };
    },

    async shop(keys) {
      const shopId = await shopOf(keys);
      const shop = await engine.shop(shopId);
      if (!shop) throw new Refusal('needs_shop');
      const tickets = await engine.tickets();
      const record = shopRecord(tickets, shopId);
      const viewer = { shopId, customerId: await engine.whoHas('customer', keys.customerKey) };
      const mine = tickets
        .filter((ticket) => ticket.shopId === shopId)
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      const channel = await engine.channel().then(
        (look) => look.state,
        () => 'unreachable' as const,
      );
      return {
        name: shop.name,
        trade: shop.trade,
        channel,
        record,
        earnedNaira: earnedNaira(tickets, shopId),
        tickets: mine.map((ticket) =>
          ticketView(ticket, { name: shop.name, trade: shop.trade, record }, viewer, now()),
        ),
      };
    },

    async createTicket(input, keys) {
      const ticket = await engine.createTicket(await shopOf(keys), input);
      return show(ticket.id, keys);
    },

    ticket: show,

    async purse(keys) {
      return engine.purse(await customerOf(keys));
    },

    async lock(ticketId, keys) {
      await engine.lockFee(ticketId, await customerOf(keys));
      return show(ticketId, keys);
    },

    async ready(ticketId, keys) {
      await engine.markReady(ticketId, await shopOf(keys));
      return show(ticketId, keys);
    },

    async collected(ticketId, keys) {
      await engine.markCollected(ticketId, await customerOf(keys));
      return show(ticketId, keys);
    },

    async notReady(ticketId, keys) {
      await engine.markNotReady(ticketId, await customerOf(keys));
      return show(ticketId, keys);
    },

    /** The Fiber details of one ticket, for its shop or the customer who locked it. */
    async proof(ticketId, keys) {
      const { viewer } = await show(ticketId, keys);
      if (!viewer.isShop && !viewer.isCustomer) throw new Refusal('not_your_ticket');
      const ticket = await engine.ticket(ticketId);
      const stubs = await Promise.all(
        ticket.stubs.map(async ({ number, paymentHash }) => {
          const look = paymentHash ? await engine.look(paymentHash) : null;
          const { invoice = null, payment = null } = look ?? {};
          return { number, paymentHash, invoice, payment };
        }),
      );
      const { balances } = await engine.channel();
      return { payments, stubs, before: ticket.balancesBefore, now: balances };
    },
  };
}
