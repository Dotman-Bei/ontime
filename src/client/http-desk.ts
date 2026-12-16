import type { Desk, Keys } from '../core/desk.ts';
import { REFUSALS, Refusal } from '../core/errors.ts';
import type { RefusalCode } from '../core/errors.ts';
import type { ModeView } from '../core/views.ts';

const isRefusal = (code: string): code is RefusalCode => Object.hasOwn(REFUSALS, code);

/** The backend's front desk, reached over HTTP. */
export function createHttpDesk(base: string): Desk & { mode(): Promise<ModeView> } {
  async function call<T>(method: 'GET' | 'POST', path: string, keys: Keys | null, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (keys?.shopKey) headers['x-ontime-shop-key'] = keys.shopKey;
    if (keys?.customerKey) headers['x-ontime-customer-key'] = keys.customerKey;
    let response: Response;
    let answer: unknown;
    try {
      const init = { method, headers, ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}) };
      response = await fetch(base + path, init);
      answer = await response.json();
    } catch {
      throw new Refusal('backend_unreachable');
    }
    if (response.ok) return answer as T;
    const { code, message } = answer as { code: string; message: string };
    throw isRefusal(code) ? new Refusal(code, message) : new Error(message);
  }

  const ticketPath = (id: string, action = ''): string => `/tickets/${encodeURIComponent(id)}${action}`;

  return {
    mode: () => call('GET', '/mode', null),
    signUpShop: (input) => call('POST', '/shops', null, input),
    createPurse: () => call('POST', '/customers', null),
    shop: (keys) => call('GET', '/shop', keys),
    createTicket: (input, keys) => call('POST', '/tickets', keys, input),
    ticket: (id, keys) => call('GET', ticketPath(id), keys),
    purse: (keys) => call('GET', '/purse', keys),
    lock: (id, keys) => call('POST', ticketPath(id, '/lock'), keys),
    ready: (id, keys) => call('POST', ticketPath(id, '/ready'), keys),
    collected: (id, keys) => call('POST', ticketPath(id, '/collected'), keys),
    notReady: (id, keys) => call('POST', ticketPath(id, '/not-ready'), keys),
    proof: (id, keys) => call('GET', ticketPath(id, '/proof'), keys),
  };
}
