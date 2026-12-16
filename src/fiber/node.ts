/**
 * A small typed JSON-RPC client for a Fiber node (fnn v0.10.1).
 * It has no dependencies, so the proof scripts run before `npm install`.
 * Numbers cross the wire as hex strings in shannons or milliseconds.
 */

export type InvoiceStatus = 'Open' | 'Cancelled' | 'Expired' | 'Received' | 'Paid';
export type PaymentStatus = 'Created' | 'Inflight' | 'Success' | 'Failed';

export interface Script {
  code_hash: string;
  hash_type: string;
  args: string;
}

export interface NodeInfo {
  version: string;
  pubkey: string;
  default_funding_lock_script: Script;
}

export interface PendingTlc {
  payment_hash: string;
  amount: string;
  expiry: string;
}

export interface ChannelInfo {
  channel_id: string;
  pubkey: string;
  state: { state_name: string };
  local_balance: string;
  offered_tlc_balance: string;
  remote_balance: string;
  received_tlc_balance: string;
  pending_tlcs: PendingTlc[];
  enabled: boolean;
  failure_detail?: string | null;
}

export interface HoldInvoiceRequest {
  amountShannons: bigint;
  paymentHash: string;
  finalExpiryDeltaMs: number;
  expirySeconds: number;
  description: string;
}

/** The node did not answer. The call may or may not have taken effect. */
export class NodeUnreachable extends Error {
  override readonly name = 'NodeUnreachable';
}

/** The node answered and said no. */
export class NodeRefused extends Error {
  override readonly name = 'NodeRefused';
}

export interface FiberNode {
  nodeInfo(): Promise<NodeInfo>;
  connectPeer(address: string): Promise<void>;
  peerPubkeys(): Promise<string[]>;
  openChannel(pubkey: string, fundingShannons: bigint): Promise<void>;
  channels(pubkey: string): Promise<ChannelInfo[]>;
  pendingChannels(pubkey: string): Promise<ChannelInfo[]>;
  newHoldInvoice(request: HoldInvoiceRequest): Promise<string>;
  getInvoice(paymentHash: string): Promise<{ invoice_address: string; status: InvoiceStatus } | null>;
  cancelInvoice(paymentHash: string): Promise<void>;
  settleInvoice(paymentHash: string, preimage: string): Promise<void>;
  sendPayment(invoice: string, tlcExpiryLimitMs: number): Promise<void>;
  getPayment(paymentHash: string): Promise<{ status: PaymentStatus; fee: string } | null>;
}

export const toHex = (value: bigint | number): string => `0x${BigInt(value).toString(16)}`;

interface RpcReply {
  result?: unknown;
  error?: { code: number; message: string };
}

export async function callRpc<T>(
  url: string,
  method: string,
  params: unknown[],
  timeoutMs = 15_000,
): Promise<T> {
  let reply: RpcReply;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 1, jsonrpc: '2.0', method, params }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    reply = (await response.json()) as RpcReply;
  } catch (cause) {
    throw new NodeUnreachable(`${method}: no usable answer from the node`, { cause });
  }
  if (reply.error) throw new NodeRefused(`${method}: ${reply.error.message}`);
  return reply.result as T;
}

async function orNull<T>(call: Promise<T>, missing: RegExp): Promise<T | null> {
  try {
    return await call;
  } catch (error) {
    if (error instanceof NodeRefused && missing.test(error.message)) return null;
    throw error;
  }
}

export function createFiberNode(url: string): FiberNode {
  const call = <T>(method: string, params: Record<string, unknown> | null = null): Promise<T> =>
    callRpc<T>(url, method, params === null ? [] : [params]);

  return {
    nodeInfo: () => call<NodeInfo>('node_info'),
    async connectPeer(address) {
      await call('connect_peer', { address });
    },
    async peerPubkeys() {
      const { peers } = await call<{ peers: { pubkey: string }[] }>('list_peers');
      return peers.map((peer) => peer.pubkey);
    },
    async openChannel(pubkey, fundingShannons) {
      await call('open_channel', { pubkey, funding_amount: toHex(fundingShannons), public: true });
    },
    async channels(pubkey) {
      return (await call<{ channels: ChannelInfo[] }>('list_channels', { pubkey })).channels;
    },
    async pendingChannels(pubkey) {
      const params = { pubkey, only_pending: true };
      return (await call<{ channels: ChannelInfo[] }>('list_channels', params)).channels;
    },
    async newHoldInvoice(request) {
      const result = await call<{ invoice_address: string }>('new_invoice', {
        amount: toHex(request.amountShannons),
        currency: 'Fibt',
        description: request.description,
        payment_hash: request.paymentHash,
        hash_algorithm: 'sha256',
        expiry: toHex(request.expirySeconds),
        final_expiry_delta: toHex(request.finalExpiryDeltaMs),
      });
      return result.invoice_address;
    },
    getInvoice: (paymentHash) =>
      orNull(call('get_invoice', { payment_hash: paymentHash }), /invoice not found/i),
    async cancelInvoice(paymentHash) {
      await call('cancel_invoice', { payment_hash: paymentHash });
    },
    async settleInvoice(paymentHash, preimage) {
      await call('settle_invoice', { payment_hash: paymentHash, payment_preimage: preimage });
    },
    async sendPayment(invoice, tlcExpiryLimitMs) {
      await call('send_payment', { invoice, tlc_expiry_limit: toHex(tlcExpiryLimitMs) });
    },
    getPayment: (paymentHash) =>
      orNull(call('get_payment', { payment_hash: paymentHash }), /payment session not found/i),
  };
}
