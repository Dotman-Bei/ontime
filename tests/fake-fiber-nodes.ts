/**
 * Two fake Fiber nodes that share one channel, served over real HTTP JSON-RPC.
 * They follow the v0.10.1 rules OnTime depends on, including the refusals. Tests only.
 */
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

interface FakeHold {
  amount: bigint;
  invoice: 'Open' | 'Received' | 'Cancelled' | 'Paid';
  payment: 'Inflight' | 'Success' | 'Failed' | null;
  preimage: string | null;
  expiryDelta: number;
  lockEndsAt: number;
}

export interface FakeNodesOptions {
  channel?: 'none' | 'ready';
  /** A cancelled payment never comes back: the failure the proof must catch. */
  cancelNeverReturns?: boolean;
  /** Refuse the nth payment (1 is the first). */
  refusePaymentNumber?: number;
}

const CKB = 100_000_000n;
const HOUR_MS = 3_600_000;
const hex = (value: bigint | number): string => `0x${BigInt(value).toString(16)}`;

export async function startFakeNodes(options: FakeNodesOptions = {}) {
  const holds = new Map<string, FakeHold>();
  const calls: { node: 'customer' | 'shop'; method: string; params: Record<string, unknown> }[] = [];
  let channel: 'none' | 'ready' = options.channel ?? 'none';
  let customerLocal = 400n * CKB;
  let shopLocal = 0n;
  let payments = 0;
  let connected = channel === 'ready';

  const sum = (wanted: (hold: FakeHold) => boolean): bigint =>
    [...holds.values()].filter(wanted).reduce((total, hold) => total + hold.amount, 0n);
  const inflight = (hold: FakeHold): boolean => hold.payment === 'Inflight';

  function channelView(node: 'customer' | 'shop') {
    const locked = hex(sum(inflight));
    const tlcs = [...holds].filter(([, hold]) => inflight(hold));
    return {
      channel_id: `0x${'c1'.repeat(32)}`,
      pubkey: node === 'customer' ? 'shop-pubkey' : 'customer-pubkey',
      state: { state_name: 'ChannelReady' },
      local_balance: hex(node === 'customer' ? customerLocal : shopLocal),
      remote_balance: hex(node === 'customer' ? shopLocal : customerLocal),
      offered_tlc_balance: node === 'customer' ? locked : '0x0',
      received_tlc_balance: node === 'customer' ? '0x0' : locked,
      pending_tlcs: tlcs.map(([hash, hold]) => ({
        payment_hash: hash,
        amount: hex(hold.amount),
        expiry: hex(hold.lockEndsAt),
      })),
      enabled: true,
    };
  }

  function need(hash: unknown): FakeHold {
    const hold = holds.get(String(hash));
    if (!hold) throw new Error('invoice not found');
    return hold;
  }

  function answer(node: 'customer' | 'shop', method: string, params: Record<string, unknown>): unknown {
    switch (method) {
      case 'node_info':
        return {
          version: '0.10.1',
          pubkey: `${node}-pubkey`,
          default_funding_lock_script: { code_hash: '0x00', hash_type: 'type', args: '0x00' },
        };
      case 'connect_peer':
        connected = true;
        return null;
      case 'list_peers': {
        const peer = { pubkey: node === 'customer' ? 'shop-pubkey' : 'customer-pubkey' };
        return { peers: connected ? [peer] : [] };
      }
      case 'open_channel':
        if (!connected) throw new Error('peer not connected');
        channel = 'ready';
        return { temporary_channel_id: `0x${'d2'.repeat(32)}` };
      case 'list_channels':
        return { channels: channel === 'ready' && !params['only_pending'] ? [channelView(node)] : [] };
      case 'new_invoice': {
        const hash = String(params['payment_hash']);
        if (holds.has(hash)) throw new Error('invoice already exists');
        if (params['payment_preimage'] !== undefined) throw new Error('a hold invoice has no preimage');
        if (params['hash_algorithm'] !== 'sha256') throw new Error('expected sha256');
        holds.set(hash, {
          amount: BigInt(String(params['amount'])),
          invoice: 'Open',
          payment: null,
          preimage: null,
          expiryDelta: Number(params['final_expiry_delta']),
          lockEndsAt: 0,
        });
        return { invoice_address: `fibt-${hash}` };
      }
      case 'get_invoice': {
        const hold = need(params['payment_hash']);
        return { invoice_address: `fibt-${String(params['payment_hash'])}`, status: hold.invoice };
      }
      case 'send_payment': {
        const hash = String(params['invoice']).replace('fibt-', '');
        const hold = need(hash);
        if (hold.payment === 'Inflight' || hold.payment === 'Success') {
          throw new Error(`Payment session already exists: ${hash}`);
        }
        payments += 1;
        if (payments === options.refusePaymentNumber) throw new Error('Failed to build route');
        if (Number(params['tlc_expiry_limit']) < hold.expiryDelta + 4 * HOUR_MS) {
          throw new Error('tlc_expiry_limit is too small');
        }
        if (hold.invoice !== 'Open' || customerLocal - sum(inflight) < hold.amount) {
          hold.payment = 'Failed';
        } else {
          hold.payment = 'Inflight';
          hold.invoice = 'Received';
          hold.lockEndsAt = Date.now() + hold.expiryDelta + 4 * HOUR_MS;
        }
        return { payment_hash: hash, status: 'Created', fee: '0x0' };
      }
      case 'get_payment': {
        const hold = holds.get(String(params['payment_hash']));
        if (!hold?.payment) throw new Error('Invalid parameter: Payment session not found: Hash256(…)');
        return { payment_hash: params['payment_hash'], status: hold.payment, fee: '0x0' };
      }
      case 'cancel_invoice': {
        const hold = need(params['payment_hash']);
        if (hold.invoice === 'Paid') throw new Error('invoice already paid');
        if (hold.invoice === 'Cancelled') throw new Error('invoice already cancelled');
        if (hold.preimage) throw new Error('payment preimage already exists');
        hold.invoice = 'Cancelled';
        if (hold.payment === 'Inflight' && !options.cancelNeverReturns) hold.payment = 'Failed';
        return { status: 'Cancelled' };
      }
      case 'settle_invoice': {
        const hash = String(params['payment_hash']);
        const preimage = String(params['payment_preimage']);
        const hold = need(hash);
        const digest = createHash('sha256').update(Buffer.from(preimage.slice(2), 'hex')).digest('hex');
        if (`0x${digest}` !== hash) throw new Error('hash mismatch');
        if (hold.invoice === 'Open') throw new Error('invoice is still open');
        if (hold.invoice !== 'Received') throw new Error(`invoice already ${hold.invoice}`);
        hold.preimage = preimage;
        if (hold.payment === 'Inflight') {
          hold.invoice = 'Paid';
          hold.payment = 'Success';
          customerLocal -= hold.amount;
          shopLocal += hold.amount;
        }
        return {};
      }
      default:
        throw new Error(`the fake node does not know ${method}`);
    }
  }

  async function serve(node: 'customer' | 'shop') {
    const server = createServer(async (request, response) => {
      let body = '';
      for await (const chunk of request) body += String(chunk);
      const { method, params } = JSON.parse(body) as { method: string; params: Record<string, unknown>[] };
      const first = params[0] ?? {};
      calls.push({ node, method, params: first });
      let reply: Record<string, unknown>;
      try {
        reply = { jsonrpc: '2.0', id: 1, result: answer(node, method, first) };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        reply = { jsonrpc: '2.0', id: 1, error: { code: -32000, message } };
      }
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify(reply));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    return { url: `http://127.0.0.1:${port}`, server };
  }

  const customer = await serve('customer');
  const shop = await serve('shop');

  return {
    customerUrl: customer.url,
    shopUrl: shop.url,
    calls,
    /** The node gave the money back by itself: the payment fails, the invoice stays Received. */
    endLock(hash: string) {
      need(hash).payment = 'Failed';
    },
    async stop() {
      for (const { server } of [customer, shop]) {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    },
  };
}
