/**
 * Proves the mechanism OnTime depends on, between our own two testnet nodes:
 * lock five hold payments, cancel two, release three, then check every state and both balances.
 * Needs only Node 22 and the two running, funded nodes. Test money only.
 *   node scripts/fiber-proof.ts           runs the proof and saves what happened
 *   node scripts/fiber-proof.ts --check   moves nothing: asks both nodes if the saved run is true
 * Release secrets stay in memory and are never printed or saved. It never starts or stops a node.
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createFiberNode } from '../src/fiber/node.ts';
import type { ChannelInfo } from '../src/fiber/node.ts';

const CUSTOMER_URL = process.env['CUSTOMER_NODE_URL'] ?? 'http://127.0.0.1:8227';
const SHOP_URL = process.env['SHOP_NODE_URL'] ?? 'http://127.0.0.1:8237';
const SHOP_PEER = process.env['SHOP_NODE_PEER'] ?? '/ip4/127.0.0.1/tcp/8238';
const OUTPUT = process.env['PROOF_OUTPUT'] ?? 'docs/evidence/fiber-proof.json';
const WAIT_MS = Number(process.env['PROOF_WAIT_MS'] ?? 180_000);

const CKB = 100_000_000n;
const CHANNEL_CKB = 500n;
const STUB = 2n * CKB;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const WINDOW = 10 * MINUTE;
const FINAL_EXPIRY_DELTA = WINDOW + 160 * MINUTE;
const TLC_EXPIRY_LIMIT = FINAL_EXPIRY_DELTA + 6 * HOUR;
const LONGEST_LOCK = FINAL_EXPIRY_DELTA + 4 * HOUR + MINUTE;
const CHANNEL_WAIT = 30 * MINUTE;
const SLOW_RETURN = 20_000;

const customer = createFiberNode(CUSTOMER_URL);
const shop = createFiberNode(SHOP_URL);
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inCkb = (shannons: bigint): string => `${Number(shannons) / Number(CKB)} CKB`;
const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;

async function waitUntil(label: string, limitMs: number, check: () => Promise<boolean>): Promise<number> {
  const start = Date.now();
  while (!(await check())) {
    if (Date.now() - start > limitMs) throw new Error(`${label}: still not done after ${seconds(limitMs)}`);
    await pause(limitMs > 5 * MINUTE ? 3000 : 200);
  }
  return Date.now() - start;
}

const isReady = (channel: ChannelInfo): boolean => channel.state.state_name === 'ChannelReady';
const spendable = (channel: ChannelInfo): bigint =>
  BigInt(channel.local_balance) - BigInt(channel.offered_tlc_balance);

async function readyChannel(node: typeof customer, peer: string): Promise<ChannelInfo | undefined> {
  return (await node.channels(peer)).find(isReady);
}

async function openChannel(customerKey: string, shopKey: string): Promise<void> {
  if (await readyChannel(customer, shopKey)) {
    console.log('Channel: a ready one already exists, so it is reused');
    return;
  }
  await customer.connectPeer(SHOP_PEER);
  await waitUntil('Connecting the nodes', 30_000, async () =>
    (await customer.peerPubkeys()).includes(shopKey),
  );
  const opening = (await customer.pendingChannels(shopKey)).some((channel) => !channel.failure_detail);
  if (!opening) {
    console.log(`Channel: opening one with ${CHANNEL_CKB} CKB. This is on chain and takes minutes.`);
    await customer.openChannel(shopKey, CHANNEL_CKB * CKB);
  }
  const took = await waitUntil('Opening the channel', CHANNEL_WAIT, async () =>
    Boolean((await readyChannel(customer, shopKey)) && (await readyChannel(shop, customerKey))),
  );
  console.log(`Channel: ready after ${seconds(took)}`);
}

async function balances(customerKey: string, shopKey: string) {
  const mine = await readyChannel(customer, shopKey);
  const theirs = await readyChannel(shop, customerKey);
  if (!mine || !theirs) throw new Error('The channel is not ready on both nodes');
  return {
    customerLocal: BigInt(mine.local_balance),
    customerSpendable: spendable(mine),
    customerLocked: BigInt(mine.offered_tlc_balance),
    shopLocal: BigInt(theirs.local_balance),
    tlcs: mine.pending_tlcs,
  };
}

const failures: string[] = [];
const expect = (ok: boolean, message: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
  if (!ok) failures.push(message);
};

/** Reads a saved run and asks both nodes again. Safe to repeat. */
async function checkSavedRun(): Promise<boolean> {
  const saved = JSON.parse(readFileSync(OUTPUT, 'utf8')) as {
    passed: boolean;
    ends: { stub: number; hash: string; invoice: string; payment: string }[];
  };
  expect(saved.passed && saved.ends.length === 5, 'the saved run passed, with five stubs');
  for (const end of saved.ends) {
    const invoice = (await shop.getInvoice(end.hash))?.status;
    const payment = (await customer.getPayment(end.hash))?.status;
    const want = end.stub <= 2 ? ['Cancelled', 'Failed'] : ['Paid', 'Success'];
    expect(invoice === want[0] && payment === want[1], `stub ${end.stub} is ${invoice} / ${payment}`);
  }
  return failures.length === 0;
}

if (process.argv.includes('--check')) {
  const agreed = await checkSavedRun();
  console.log(agreed ? 'PASS' : 'FAIL');
  process.exit(agreed ? 0 : 1);
}

const customerKey = (await customer.nodeInfo()).pubkey;
const shopKey = (await shop.nodeInfo()).pubkey;
await openChannel(customerKey, shopKey);
const before = await balances(customerKey, shopKey);

const stubs = Array.from({ length: 5 }, (_, position) => {
  const secret = randomBytes(32);
  const hash = createHash('sha256').update(secret).digest('hex');
  return { number: position + 1, secret: `0x${secret.toString('hex')}`, hash: `0x${hash}` };
});
const timings: { stub: number; step: 'lock' | 'return' | 'pay'; ms: number }[] = [];

async function lockStub(stub: (typeof stubs)[number]): Promise<void> {
  const start = Date.now();
  const invoice = await shop.newHoldInvoice({
    amountShannons: STUB,
    paymentHash: stub.hash,
    finalExpiryDeltaMs: FINAL_EXPIRY_DELTA,
    expirySeconds: 600,
    description: `OnTime proof, stub ${stub.number} of 5`,
  });
  await customer.sendPayment(invoice, TLC_EXPIRY_LIMIT);
  await waitUntil(`Locking stub ${stub.number}`, WAIT_MS, async () => {
    const payment = await customer.getPayment(stub.hash);
    if (payment?.status === 'Failed') throw new Error(`Locking stub ${stub.number}: the payment failed`);
    return (await shop.getInvoice(stub.hash))?.status === 'Received';
  });
  timings.push({ stub: stub.number, step: 'lock', ms: Date.now() - start });
  console.log(`Stub ${stub.number}: locked in ${seconds(Date.now() - start)}`);
}

try {
  for (const stub of stubs) await lockStub(stub);
} catch (error) {
  console.log('A stub did not lock, so every stub is being cancelled.');
  for (const stub of stubs) await shop.cancelInvoice(stub.hash).catch(() => undefined);
  throw error;
}

const locked = await balances(customerKey, shopKey);
const lockEnds = stubs.map((stub) => {
  const tlc = locked.tlcs.find((candidate) => candidate.payment_hash === stub.hash);
  return tlc ? Number(BigInt(tlc.expiry)) : 0;
});
expect(locked.customerLocked - before.customerLocked === 5n * STUB, 'five stubs, 10 CKB, are locked');
expect(
  lockEnds.every((end) => end > Date.now() && end - Date.now() <= LONGEST_LOCK),
  `every lock ends within ${seconds(LONGEST_LOCK)}`,
);

for (const stub of stubs.slice(0, 2)) {
  const start = Date.now();
  await shop.cancelInvoice(stub.hash);
  await waitUntil(`Returning stub ${stub.number}`, WAIT_MS, async () =>
    (await customer.getPayment(stub.hash))?.status === 'Failed',
  ).catch((error: unknown) => {
    failures.push(`stub ${stub.number} did not come back`);
    console.log(error instanceof Error ? error.message : String(error));
  });
  timings.push({ stub: stub.number, step: 'return', ms: Date.now() - start });
  console.log(`Stub ${stub.number}: returned in ${seconds(Date.now() - start)}`);
}

for (const stub of stubs.slice(2)) {
  const start = Date.now();
  await shop.settleInvoice(stub.hash, stub.secret);
  await waitUntil(`Paying stub ${stub.number}`, WAIT_MS, async () => {
    const payment = await customer.getPayment(stub.hash);
    return payment?.status === 'Success' && (await shop.getInvoice(stub.hash))?.status === 'Paid';
  });
  timings.push({ stub: stub.number, step: 'pay', ms: Date.now() - start });
  console.log(`Stub ${stub.number}: paid in ${seconds(Date.now() - start)}`);
}

const ends = await Promise.all(
  stubs.map(async (stub) => {
    const payment = await customer.getPayment(stub.hash);
    const invoice = await shop.getInvoice(stub.hash);
    return { stub: stub.number, hash: stub.hash, invoice: invoice?.status, payment: payment?.status, fee: payment?.fee };
  }),
);
await waitUntil('Balances settling', Math.min(30_000, WAIT_MS), async () =>
  (await balances(customerKey, shopKey)).customerLocked === before.customerLocked,
).catch(() => undefined);
const after = await balances(customerKey, shopKey);

console.table(ends.map(({ stub, invoice, payment }) => ({ stub, invoice, payment })));
for (const end of ends) {
  const want = end.stub <= 2 ? ['Cancelled', 'Failed'] : ['Paid', 'Success'];
  expect(end.invoice === want[0] && end.payment === want[1], `stub ${end.stub} is ${want.join(' / ')}`);
}
expect(ends.slice(2).every((end) => BigInt(end.fee ?? '0x1') === 0n), 'no fee was charged');
expect(before.customerLocal - after.customerLocal === 3n * STUB, 'the customer node is down by exactly 6 CKB');
expect(after.shopLocal - before.shopLocal === 3n * STUB, 'the shop node is up by exactly 6 CKB');
expect(after.customerLocked === before.customerLocked, 'nothing is left locked');

const slowest = Math.max(...timings.filter((timing) => timing.step === 'return').map((timing) => timing.ms));
if (slowest > SLOW_RETURN) {
  console.log(`NOTE: a return took ${seconds(slowest)}. Raise the demo interval before filming.`);
}
console.log(`Customer: ${inCkb(before.customerSpendable)} spendable before, ${inCkb(after.customerSpendable)} after`);

const report = {
  ranAt: new Date().toISOString(),
  passed: failures.length === 0,
  failures,
  timings,
  ends,
  lockEnds: lockEnds.map((end) => new Date(end).toISOString()),
  customerNode: { localBefore: inCkb(before.customerLocal), localAfter: inCkb(after.customerLocal) },
  shopNode: { localBefore: inCkb(before.shopLocal), localAfter: inCkb(after.shopLocal) },
};
mkdirSync(OUTPUT.replace(/[^/\\]+$/, '') || '.', { recursive: true });
writeFileSync(OUTPUT, `${JSON.stringify(report, null, 2)}\n`);
console.log(failures.length === 0 ? 'PASS' : `FAIL: ${failures.join('; ')}`);
process.exitCode = failures.length === 0 ? 0 : 1;
