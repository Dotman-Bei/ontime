/** Rehearses the whole film against fake nodes, at the real demo timing. Takes about a minute. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { startFakeNodes } from '../tests/fake-fiber-nodes.ts';

test('two stubs return, three are paid, and the evidence agrees', async () => {
  const nodes = await startFakeNodes({});
  const folder = mkdtempSync(join(tmpdir(), 'ontime-rehearsal-'));
  const database = join(folder, 'rehearsal.sqlite');
  const output = join(folder, 'live-journey.json');
  const env = {
    ...process.env,
    CUSTOMER_NODE_URL: nodes.customerUrl,
    SHOP_NODE_URL: nodes.shopUrl,
    REHEARSAL_DB: database,
    REHEARSAL_OUTPUT: output,
    ONTIME_DB: database,
  };
  const run = async (...args: string[]) => {
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', ...args], { env });
    let text = '';
    child.stdout.on('data', (chunk) => (text += String(chunk)));
    child.stderr.on('data', (chunk) => (text += String(chunk)));
    const code = await new Promise<number | null>((resolve) => child.on('close', resolve));
    return { code, text };
  };

  try {
    const journey = await run('scripts/live-journey.ts');
    assert.equal(journey.code, 0, journey.text);
    assert.match(journey.text, /PASS\s*$/);

    const evidence = await run('scripts/evidence.ts');
    assert.equal(evidence.code, 0, evidence.text);
    assert.equal(evidence.text.match(/Cancelled.+Failed/g)?.length, 2, evidence.text);
    assert.equal(evidence.text.match(/Paid.+Success/g)?.length, 3, evidence.text);

    const callsBefore = nodes.calls.length;
    const check = await run('scripts/live-journey.ts', '--check');
    assert.equal(check.code, 0, check.text);
    const asked = new Set(nodes.calls.slice(callsBefore).map((call) => call.method));
    assert.deepEqual([...asked].sort(), ['get_invoice', 'get_payment']);

    const secrets = nodes.calls.flatMap((call) =>
      call.method === 'settle_invoice' ? [String(call.params['payment_preimage']).slice(2)] : [],
    );
    assert.equal(secrets.length, 3);
    const seen = journey.text + evidence.text + check.text + readFileSync(output, 'utf8');
    for (const secret of secrets) assert.ok(!seen.includes(secret), 'a release secret was shown');
  } finally {
    await nodes.stop();
  }
});
