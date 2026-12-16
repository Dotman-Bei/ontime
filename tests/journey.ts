import { CUSTOMER_KEY_HEADER, SHOP_KEY_HEADER } from '../src/server/app.ts';

/** Talks to a running backend the way the pages do: over HTTP, with two keys. */
export function createVisitor(url: string) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };

  async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const init = { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
    const response = await fetch(`${url}/api${path}`, init);
    const answer = (await response.json()) as T & { code?: string };
    if (!response.ok) throw Object.assign(new Error(`${path}: ${answer.code}`), { status: response.status });
    return answer;
  }

  return {
    get: <T>(path: string) => call<T>('GET', path),
    post: <T>(path: string, body: unknown = {}) => call<T>('POST', path, body),
    async signUp(name: string): Promise<void> {
      const { shopKey } = await call<{ shopKey: string }>('POST', '/shops', { name, trade: 'laundry' });
      headers[SHOP_KEY_HEADER] = shopKey;
    },
    async takePurse(): Promise<void> {
      const { customerKey } = await call<{ customerKey: string }>('POST', '/customers', {});
      headers[CUSTOMER_KEY_HEADER] = customerKey;
    },
  };
}

export async function until<T>(read: () => Promise<T>, done: (value: T) => boolean, limitMs: number): Promise<T> {
  const start = Date.now();
  for (;;) {
    const value = await read();
    if (done(value)) return value;
    if (Date.now() - start > limitMs) {
      throw new Error(`Still waiting after ${limitMs / 1000} s: ${JSON.stringify(value).slice(0, 400)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
