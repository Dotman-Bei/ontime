/** Runs the proof against fake nodes. Uses Node's own test runner, so nothing needs installing. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { startFakeNodes } from '../tests/fake-fiber-nodes.ts';
import type { FakeNodesOptions } from '../tests/fake-fiber-nodes.ts';

async function runProof(options: FakeNodesOptions) {
  const nodes = await startFakeNodes(options);
  const output = join(mkdtempSync(join(tmpdir(), 'ontime-proof-')), 'proof.json');
  const env = {
    ...process.env,
    CUSTOMER_NODE_URL: nodes.customerUrl,
    SHOP_NODE_URL: nodes.shopUrl,
    PROOF_OUTPUT: output,
    PROOF_WAIT_MS: '1500',
  };
  const run = async (...args: string[]) => {
    const child = spawn(process.execPath, ['scripts/fiber-proof.ts', ...args], { env });
    let text = '';
    child.stdout.on('data', (chunk) => (text += String(chunk)));
    child.stderr.on('data', (chunk) => (text += String(chunk)));
    const code = await new Promise<number | null>((resolve) => child.on('close', resolve));
    return { code, text };
  };
  try {
    const proof = await run();
    const calls = [...nodes.calls];
    const check = proof.code === 0 ? await run('--check') : null;
    return { ...proof, calls, check, checkCalls: nodes.calls.slice(calls.length), output };
  } finally {
    await nodes.stop();
  }
}

test('opens a channel, returns two stubs, pays three, and passes', async () => {
  const { code, text, calls, check, checkCalls, output } = await runProof({});
  assert.equal(code, 0, text);
  assert.match(text, /PASS\s*$/);
  assert.equal(calls.filter((call) => call.method === 'open_channel').length, 1);
  const report = JSON.parse(readFileSync(output, 'utf8')) as { passed: boolean };
  assert.equal(report.passed, true);

  assert.equal(check?.code, 0, check?.text);
  const asked = new Set(checkCalls.map((call) => call.method));
  assert.deepEqual([...asked].sort(), ['get_invoice', 'get_payment']);
});

test('reuses a ready channel', async () => {
  const { code, calls } = await runProof({ channel: 'ready' });
  assert.equal(code, 0);
  assert.equal(calls.filter((call) => call.method === 'open_channel').length, 0);
});

test('fails when a cancelled stub does not come back', async () => {
  const { code, text } = await runProof({ channel: 'ready', cancelNeverReturns: true });
  assert.equal(code, 1);
  assert.match(text, /stub 1 did not come back/);
});

test('cancels what it locked when a later stub fails to lock', async () => {
  const { code, text, calls } = await runProof({ channel: 'ready', refusePaymentNumber: 3 });
  assert.equal(code, 1);
  assert.match(text, /every stub is being cancelled/);
  assert.equal(calls.filter((call) => call.method === 'settle_invoice').length, 0);
  assert.equal(calls.filter((call) => call.method === 'cancel_invoice').length, 5);
});

test('never prints or saves a release secret', async () => {
  const { text, calls, output } = await runProof({ channel: 'ready' });
  const secrets = calls.flatMap((call) =>
    call.method === 'settle_invoice' ? [String(call.params['payment_preimage'])] : [],
  );
  assert.equal(secrets.length, 3);
  const saved = readFileSync(output, 'utf8');
  for (const secret of secrets) {
    assert.ok(!text.includes(secret.slice(2)) && !saved.includes(secret.slice(2)));
  }
});
