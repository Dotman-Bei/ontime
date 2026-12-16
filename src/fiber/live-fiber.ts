import { holdState } from '../core/hold-state.ts';
import { nairaToShannons } from '../core/money.ts';
import { FiberRefused, FiberUnreachable } from '../core/ports.ts';
import type { ChannelLook, ChannelState, FiberPort } from '../core/ports.ts';
import { NodeRefused, NodeUnreachable, createFiberNode } from './node.ts';
import type { ChannelInfo } from './node.ts';

export interface LiveFiberSettings {
  customerUrl: string;
  shopUrl: string;
  /** The shop node's peer address, such as /ip4/127.0.0.1/tcp/8238. */
  shopPeer: string;
}

const CHANNEL_SHANNONS = 50_000_000_000n; // 500 CKB
const INVOICE_OPEN_SECONDS = 600;
/** After asking for a channel, wait this long before ever asking again. */
const OPEN_AGAIN_MS = 10 * 60_000;

/** Passes a call on, turning node errors into the two kinds the engine understands. */
async function ask<T>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (error) {
    if (error instanceof NodeUnreachable) throw new FiberUnreachable(error.message, { cause: error });
    if (error instanceof NodeRefused) throw new FiberRefused(error.message, { cause: error });
    throw error;
  }
}

const readyOnes = (channels: ChannelInfo[]): ChannelInfo[] =>
  channels.filter((channel) => channel.state.state_name === 'ChannelReady');

const sum = (channels: ChannelInfo[], field: 'local_balance' | 'offered_tlc_balance'): bigint =>
  channels.reduce((total, channel) => total + BigInt(channel[field]), 0n);

/** A node's `local_balance` still includes what is locked, so take that off. */
function balanceOf(channels: ChannelInfo[]) {
  const locked = sum(channels, 'offered_tlc_balance');
  return {
    availableShannons: String(sum(channels, 'local_balance') - locked),
    lockedShannons: String(locked),
  };
}

/** Real payments: one hold payment per stub, from the customer node to the shop node. */
export function createLiveFiber(settings: LiveFiberSettings): FiberPort {
  const customer = createFiberNode(settings.customerUrl);
  const shop = createFiberNode(settings.shopUrl);
  let keys: Promise<{ customerKey: string; shopKey: string }> | null = null;
  let askedAtMs: number | null = null;
  let refused = false;

  function nodeKeys(): Promise<{ customerKey: string; shopKey: string }> {
    keys ??= Promise.all([customer.nodeInfo(), shop.nodeInfo()]).then(([one, two]) => ({
      customerKey: one.pubkey,
      shopKey: two.pubkey,
    }));
    keys.catch(() => (keys = null));
    return keys;
  }

  async function readyChannels() {
    const { customerKey, shopKey } = await nodeKeys();
    const [mine, theirs] = await Promise.all([customer.channels(shopKey), shop.channels(customerKey)]);
    return { mine: readyOnes(mine), theirs: readyOnes(theirs), shopKey };
  }

  async function unreadyState(shopKey: string): Promise<ChannelState> {
    const pending = await customer.pendingChannels(shopKey);
    if (pending.some((channel) => !channel.failure_detail)) return 'opening';
    if (refused) return 'failed';
    return askedAtMs === null ? 'none' : 'opening';
  }

  async function ensure(): Promise<ChannelState> {
    const { mine, theirs, shopKey } = await readyChannels();
    const connected = (await customer.peerPubkeys()).includes(shopKey);
    if (!connected) await customer.connectPeer(settings.shopPeer);
    if (mine.length > 0 && theirs.length > 0) return 'ready';

    const state = await unreadyState(shopKey);
    const askedLately = askedAtMs !== null && Date.now() - askedAtMs < OPEN_AGAIN_MS;
    if (!connected || state === 'opening' || askedLately) return state === 'none' ? 'opening' : state;
    askedAtMs = Date.now();
    refused = false;
    try {
      await customer.openChannel(shopKey, CHANNEL_SHANNONS);
      return 'opening';
    } catch (error) {
      if (!(error instanceof NodeRefused)) throw error;
      refused = true;
      return 'failed';
    }
  }

  async function lookAtChannel(): Promise<ChannelLook> {
    const { mine, theirs, shopKey } = await readyChannels();
    if (mine.length === 0 || theirs.length === 0) {
      return { state: await unreadyState(shopKey), paymentsInFlight: 0, balances: null };
    }
    return {
      state: 'ready',
      paymentsInFlight: mine.reduce((count, channel) => count + channel.pending_tlcs.length, 0),
      balances: { customer: balanceOf(mine), shop: balanceOf(theirs) },
    };
  }

  return {
    kind: 'live',
    ensureChannel: () => ask(ensure()),
    channel: () => ask(lookAtChannel()),

    async createHold(hold) {
      const request = {
        amountShannons: nairaToShannons(hold.amountNaira),
        paymentHash: hold.paymentHash,
        finalExpiryDeltaMs: hold.finalExpiryDeltaMs,
        expirySeconds: INVOICE_OPEN_SECONDS,
        description: hold.description,
      };
      await ask(shop.newHoldInvoice(request));
    },

    async sendHold(paymentHash, tlcExpiryLimitMs) {
      const invoice = await ask(shop.getInvoice(paymentHash));
      if (!invoice) throw new FiberRefused('invoice not found');
      await ask(customer.sendPayment(invoice.invoice_address, tlcExpiryLimitMs));
    },

    async look(paymentHash) {
      const [invoiceInfo, paymentInfo] = await ask(
        Promise.all([shop.getInvoice(paymentHash), customer.getPayment(paymentHash)]),
      );
      const invoice = invoiceInfo?.status ?? null;
      const payment = paymentInfo?.status ?? null;
      return { state: holdState(invoice, payment), invoice, payment };
    },

    release: (paymentHash, secret) => ask(shop.settleInvoice(paymentHash, secret)),
    giveBack: (paymentHash) => ask(shop.cancelInvoice(paymentHash)),
  };
}
