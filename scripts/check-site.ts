/**
 * Checks that the public site opens for anyone, with no login, and that a ticket link loads the app.
 *   node scripts/check-site.ts https://…   checks this address and saves it
 *   node scripts/check-site.ts             checks the saved address again
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const RECORD = process.env['SITE_RECORD'] ?? 'docs/evidence/public-site.json';
const NOTICE = 'Simulated payments. Nothing on this site moves money, real or test.';

const given = process.argv[2];
const address = new URL(given ?? (JSON.parse(readFileSync(RECORD, 'utf8')) as { address: string }).address).origin;

let passed = true;
const expect = (ok: boolean, message: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`);
  passed &&= ok;
};

async function open(path: string): Promise<{ status: number; landedAt: string; text: string }> {
  const response = await fetch(address + path, { headers: { 'cache-control': 'no-cache' } });
  return { status: response.status, landedAt: response.url, text: await response.text() };
}

console.log(`Checking ${address}`);
for (const path of ['/', '/both', '/t/made-in-another-browser', '/shop/t/made-in-another-browser']) {
  const page = await open(path);
  const isApp = page.text.includes('<title>OnTime</title>') && page.text.includes('id="root"');
  expect(page.status === 200 && page.landedAt === address + path && isApp, `${path} opens the app, with no login`);
}

const script = /src="(\/assets\/[^"]+\.js)"/.exec((await open('/')).text)?.[1];
expect(script !== undefined, 'the page loads its script');
if (script) {
  const code = await open(script);
  expect(code.status === 200 && code.text.includes(NOTICE), 'the script carries the simulated notice');
  expect(!(await open(`${script}.map`)).text.includes('"mappings"'), 'no source map is published');
}

if (given && passed) {
  mkdirSync(dirname(RECORD), { recursive: true });
  writeFileSync(RECORD, `${JSON.stringify({ address, checkedAt: new Date().toISOString() }, null, 2)}\n`);
  console.log(`Saved to ${RECORD}`);
}
console.log(passed ? 'PASS' : 'FAIL');
process.exitCode = passed ? 0 : 1;
