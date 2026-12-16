/**
 * Node-side proof for the video. Reads both nodes directly, not through the app.
 *   npm run evidence                  balances, and the newest ticket's stubs
 *   npm run evidence -- --ticket ID   the same for one ticket
 *   npm run evidence -- --watch       again every two seconds, for filming
 * The database is opened read-only, and only for payment hashes. No secret is printed.
 */
import { DatabaseSync } from 'node:sqlite';
import { formatCkb } from '../src/core/money.ts';
import type { Ticket } from '../src/core/types.ts';
import { createFiberNode } from '../src/fiber/node.ts';
import type { ChannelInfo } from '../src/fiber/node.ts';

const customer = createFiberNode(process.env['CUSTOMER_NODE_URL'] ?? 'http://127.0.0.1:8227');
const shop = createFiberNode(process.env['SHOP_NODE_URL'] ?? 'http://127.0.0.1:8237');
const dbFile = process.env['ONTIME_DB'] ?? './data/ontime.sqlite';
const position = process.argv.indexOf('--ticket');
const wantedId = position === -1 ? null : process.argv[position + 1];

type PublicTicket = Pick<Ticket, 'id' | 'job' | 'status' | 'createdAtMs'> & { hashes: (string | null)[] };

function findTicket(): PublicTicket | null {
  let db: DatabaseSync;
  try {
    db = new DatabaseSync(dbFile, { readOnly: true });
  } catch {
    return null;
  }
  const rows = db.prepare("SELECT body FROM records WHERE kind = 'ticket'").all() as { body: string }[];
  db.close();
  const tickets = rows.map((row) => {
    const { id, job, status, createdAtMs, stubs } = JSON.parse(row.body) as Ticket;
    return { id, job, status, createdAtMs, hashes: stubs.map((stub) => stub.paymentHash) };
  });
  if (wantedId) return tickets.find((ticket) => ticket.id === wantedId) ?? null;
  return tickets.sort((a, b) => b.createdAtMs - a.createdAtMs)[0] ?? null;
}

function balance(channels: ChannelInfo[]) {
  const ready = channels.filter((channel) => channel.state.state_name === 'ChannelReady');
  const add = (field: 'local_balance' | 'offered_tlc_balance' | 'received_tlc_balance'): bigint =>
    ready.reduce((sum, channel) => sum + BigInt(channel[field]), 0n);
  return {
    'can spend': formatCkb(String(add('local_balance') - add('offered_tlc_balance'))),
    'locked, outgoing': formatCkb(String(add('offered_tlc_balance'))),
    'locked, incoming': formatCkb(String(add('received_tlc_balance'))),
  };
}

async function report(): Promise<void> {
  const [customerKey, shopKey] = [(await customer.nodeInfo()).pubkey, (await shop.nodeInfo()).pubkey];
  console.log(`\nRead from both nodes at ${new Date().toLocaleTimeString()}`);
  console.table({
    'Customer node': balance(await customer.channels(shopKey)),
    'Shop node': balance(await shop.channels(customerKey)),
  });

  const ticket = findTicket();
  if (!ticket) {
    console.log(wantedId ? `No ticket ${wantedId} in ${dbFile}.` : 'No ticket yet.');
    return;
  }
  console.log(`Ticket ${ticket.id}: ${ticket.job}`);
  const rows = await Promise.all(
    ticket.hashes.map(async (hash, index) => ({
      stub: index + 1,
      'payment hash': hash ? `${hash.slice(0, 14)}…` : 'not locked yet',
      'invoice on shop node': hash ? ((await shop.getInvoice(hash))?.status ?? 'none') : '-',
      'payment on customer node': hash ? ((await customer.getPayment(hash))?.status ?? 'none') : '-',
    })),
  );
  console.table(rows);
}

do {
  await report();
  if (process.argv.includes('--watch')) await new Promise((resolve) => setTimeout(resolve, 2000));
} while (process.argv.includes('--watch'));
