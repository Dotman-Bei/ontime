/**
 * Read-only check of the two Fiber nodes.
 *   node scripts/check-nodes.ts           both nodes answer, right version, different keys
 *   node scripts/check-nodes.ts --funds   each node also holds at least 562 testnet CKB, or the
 *                                         two nodes already share a ready channel
 */
import { callRpc, createFiberNode } from '../src/fiber/node.ts';
import type { Script } from '../src/fiber/node.ts';

const CUSTOMER_URL = process.env['CUSTOMER_NODE_URL'] ?? 'http://127.0.0.1:8227';
const SHOP_URL = process.env['SHOP_NODE_URL'] ?? 'http://127.0.0.1:8237';
const CKB_RPC_URL = process.env['CKB_RPC_URL'] ?? 'https://testnet.ckbapp.dev/';
const NEEDED_CKB = 562n;
const SHANNONS_PER_CKB = 100_000_000n;

const problems: string[] = [];

async function describe(name: string, url: string) {
  try {
    const info = await createFiberNode(url).nodeInfo();
    console.log(`${name}: version ${info.version}, pubkey ${info.pubkey}`);
    if (!info.version.includes('0.10.1')) problems.push(`${name} runs ${info.version}, not 0.10.1`);
    return info;
  } catch (error) {
    problems.push(`${name} at ${url}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

async function balanceCkb(script: Script): Promise<bigint> {
  const key = { script, script_type: 'lock', script_search_mode: 'exact' };
  const result = await callRpc<{ capacity: string }>(CKB_RPC_URL, 'get_cells_capacity', [key]);
  return BigInt(result.capacity) / SHANNONS_PER_CKB;
}

const customer = await describe('Customer node', CUSTOMER_URL);
const shop = await describe('Shop node', SHOP_URL);
if (customer && shop && customer.pubkey === shop.pubkey) {
  problems.push('Both addresses answer as the same node');
}

if (process.argv.includes('--funds') && customer && shop) {
  const channels = await createFiberNode(CUSTOMER_URL).channels(shop.pubkey);
  const ready = channels.some((channel) => channel.state.state_name === 'ChannelReady');
  console.log(`Ready channel between them: ${ready ? 'yes' : 'no'}`);
  for (const [name, info] of [['Customer node', customer], ['Shop node', shop]] as const) {
    const ckb = await balanceCkb(info.default_funding_lock_script);
    console.log(`${name}: ${ckb} testnet CKB on chain`);
    if (!ready && ckb < NEEDED_CKB) problems.push(`${name} has ${ckb} CKB and needs ${NEEDED_CKB}`);
  }
}

for (const problem of problems) console.log(`PROBLEM: ${problem}`);
console.log(problems.length === 0 ? 'PASS' : 'FAIL');
process.exitCode = problems.length === 0 ? 0 : 1;
