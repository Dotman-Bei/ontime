/** Web Crypto, so the same code runs in Node 22 and in the browser. */
const toHex = (bytes: Uint8Array): string =>
  [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

const fromHex = (hex: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
}

/** 128 random bits for ids, 256 for keys, as hex. */
export const randomId = (): string => toHex(crypto.getRandomValues(new Uint8Array(16)));
export const randomKey = (): string => toHex(crypto.getRandomValues(new Uint8Array(32)));

export const hashText = (text: string): Promise<string> =>
  sha256(new TextEncoder().encode(text) as Uint8Array<ArrayBuffer>);

/** The payment hash that belongs to a release secret: SHA-256 of its 32 bytes. */
export const hashSecret = async (secret: string): Promise<string> =>
  `0x${await sha256(fromHex(secret.slice(2)))}`;

export async function newSecret(): Promise<{ secret: string; paymentHash: string }> {
  const secret = `0x${randomKey()}`;
  return { secret, paymentHash: await hashSecret(secret) };
}
