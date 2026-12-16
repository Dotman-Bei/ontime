/**
 * Rehearses the film over HTTP with real testnet payments and no pages:
 * shop signs up, customer locks ₦5,000, two stubs come back, the customer collects, three are paid.
 *   node scripts/live-journey.ts           against two running, funded nodes (test money only)
 *   node scripts/live-journey.ts --check   moves nothing: asks both nodes if the saved run is true
 * It uses its own database file and leaves your tickets alone. It never starts or stops a node.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { ProofView, PurseView, ShopView, TicketView } from '../src/core/views.ts';
import { createFiberNode } from '../src/fiber/node.ts';
import { startBackend } from '../src/server/backend.ts';
import { readSettings } from '../src/server/settings.ts';
import { createVisitor, until } from '../tests/journey.ts';

const MINUTE = 60_000;
const OUTPUT = process.env['REHEARSAL_OUTPUT'] ?? 'docs/evidence/live-journey.json';
const settings = readSettings({
  FIBER_DRIVER: 'live',
  ...process.env,
  ONTIME_PORT: '0',
  ONTIME_DB: process.env['REHEARSAL_DB'] ?? './data/rehearsal.sqlite',
});
if (settings.driver !== 'live') throw new Error('This rehearsal is for real payments: FIBER_DRIVER must be live.');

/** Reads a saved run and asks both nodes again. Safe to repeat. */
async function savedRunIsTrue(customerUrl: string, shopUrl: string): Promise<boolean> {
  const saved = JSON.parse(readFileSync(OUTPUT, 'utf8')) as { passed: boolean; stubs: ProofView['stubs'] };
  const [customer, shop] = [createFiberNode(customerUrl), createFiberNode(shopUrl)];
  let agreed = saved.passed && saved.stubs.length === 5;
  for (const { number, paymentHash, invoice, payment } of saved.stubs) {
    const now = paymentHash && [
      (await shop.getInvoice(paymentHash))?.status,
      (await customer.getPayment(paymentHash))?.status,
    ];
    const same = Boolean(now) && now?.[0] === invoice && now?.[1] === payment;
    console.log(`${same ? 'ok  ' : 'FAIL'} stub ${number} is ${invoice} / ${payment}`);
    agreed &&= same;
  }
  return agreed;
}

if (process.argv.includes('--check')) {
  const agreed = await savedRunIsTrue(settings.customerUrl, settings.shopUrl);
  console.log(agreed ? 'PASS' : 'FAIL');
  process.exit(agreed ? 0 : 1);
}

const backend = await startBackend(settings);
const marks: Record<string, string> = {};
const mark = (step: string): void => {
  marks[step] = new Date().toISOString();
  console.log(`${new Date().toLocaleTimeString()}  ${step}`);
};

try {
  const visitor = createVisitor(backend.url);
  await visitor.signUp('Bimbo Laundry');
  await visitor.takePurse();
  mark('shop signed up');
  await until(() => visitor.get<ShopView>('/shop'), (shop) => shop.channel === 'ready', 30 * MINUTE);
  mark('channel ready');

  const demo = { job: 'Bag of laundry, express', feeNaira: 5000, schedule: { kind: 'demo' } };
  const { id } = await visitor.post<TicketView>('/tickets', demo);
  const see = () => visitor.get<TicketView>(`/tickets/${id}`);
  await visitor.post(`/tickets/${id}/lock`);
  const locked = await until(see, (ticket) => ticket.status !== 'locking', 2 * MINUTE);
  if (locked.status !== 'running') throw new Error('The fee did not lock. Everything went back.');
  mark('five stubs locked');

  await until(see, (ticket) => ticket.returnedNaira >= 2000, 3 * MINUTE);
  mark('two stubs returned');
  await visitor.post(`/tickets/${id}/collected`);
  const closed = await until(see, (ticket) => ticket.status === 'closed', 3 * MINUTE);
  mark('closed');

  const proof = await visitor.get<ProofView>(`/tickets/${id}/proof`);
  const purse = await visitor.get<PurseView>('/purse');
  const spent = (side: 'customer' | 'shop'): bigint =>
    BigInt(proof.now?.[side].availableShannons ?? 0) - BigInt(proof.before?.[side].availableShannons ?? 0);
  console.table(proof.stubs.map(({ number, invoice, payment }) => ({ stub: number, invoice, payment })));

  const checks = {
    'two stubs returned, three paid': closed.returnedNaira === 2000 && closed.paidNaira === 3000,
    'purse shows ₦17,000': purse.availableNaira === 17_000 && purse.lockedNaira === 0,
    'customer node is down 6 CKB': spent('customer') === -600_000_000n,
    'shop node is up 6 CKB': spent('shop') === 600_000_000n,
    'two Cancelled / Failed': proof.stubs.filter((s) => s.invoice === 'Cancelled' && s.payment === 'Failed').length === 2,
    'three Paid / Success': proof.stubs.filter((s) => s.invoice === 'Paid' && s.payment === 'Success').length === 3,
  };
  for (const [name, ok] of Object.entries(checks)) console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
  const passed = Object.values(checks).every(Boolean);
  mkdirSync(OUTPUT.replace(/[^/\\]+$/, '') || '.', { recursive: true });
  writeFileSync(OUTPUT, `${JSON.stringify({ passed, marks, checks, stubs: proof.stubs }, null, 2)}\n`);
  console.log(passed ? 'PASS' : 'FAIL');
  process.exitCode = passed ? 0 : 1;
} finally {
  await backend.stop();
}
