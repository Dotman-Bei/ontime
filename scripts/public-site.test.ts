import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';

const PAGE = '<title>OnTime</title><div id="root"></div><script type="module" src="/assets/app.js"></script>';
const SCRIPT = 'x("Simulated payments. Nothing on this site moves money, real or test.")';
const folder = (): string => mkdtempSync(join(tmpdir(), 'ontime site '));

function run(script: string, args: string[], cwd: string): Promise<{ code: number | null; output: string }> {
  return new Promise((done) => {
    const child = spawn(process.execPath, [resolve('scripts', script), ...args], { cwd });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.on('close', (code) => done({ code, output }));
  });
}

/** A tiny host that closes with its test. `route` answers a path, or returns null for "not found". */
async function host(t: TestContext, route: (path: string) => string | null, loginFor?: string): Promise<string> {
  const server = createServer((request, response) => {
    const path = request.url ?? '/';
    if (path === loginFor) return void response.writeHead(302, { location: '/login' }).end();
    const body = route(path);
    response.writeHead(body === null ? 404 : 200).end(body ?? 'not found');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
const goodHost = (path: string): string => (path === '/assets/app.js' ? SCRIPT : PAGE);

test('a good site passes, is saved, and passes again from the saved address', async (t) => {
  const cwd = folder();
  const site = await host(t, goodHost);
  const first = await run('check-site.ts', [site], cwd);
  assert.equal(first.code, 0, first.output);
  const saved = JSON.parse(readFileSync(join(cwd, 'docs/evidence/public-site.json'), 'utf8')) as { address: string };
  assert.equal(saved.address, site);
  const again = await run('check-site.ts', [], cwd);
  assert.equal(again.code, 0, again.output);
  assert.match(again.output, /PASS/);
});

test('a site behind a login fails and is not saved', async (t) => {
  const cwd = folder();
  const site = await host(t, goodHost, '/');
  const result = await run('check-site.ts', [site], cwd);
  assert.equal(result.code, 1);
  assert.match(result.output, /FAIL \/ opens the app/);
  assert.equal(existsSync(join(cwd, 'docs')), false);
});

test('a ticket link that reaches the host error page fails', async (t) => {
  const site = await host(t, (path) => (path.includes('/t/') ? null : goodHost(path)));
  const result = await run('check-site.ts', [site], folder());
  assert.equal(result.code, 1);
  assert.match(result.output, /FAIL \/t\/made-in-another-browser/);
});

test('packing copies only the built files and the hosting rules', async () => {
  const cwd = folder();
  mkdirSync(join(cwd, 'dist/assets'), { recursive: true });
  writeFileSync(join(cwd, 'dist/index.html'), PAGE);
  writeFileSync(join(cwd, 'dist/assets/app.js'), SCRIPT);
  writeFileSync(join(cwd, '.env'), 'FIBER_DRIVER=live');
  const target = join(folder(), 'out');
  const result = await run('pack-site.ts', [target], cwd);
  assert.equal(result.code, 0, result.output);
  assert.deepEqual(readdirSync(target).sort(), ['assets', 'index.html', 'vercel.json']);
  const rules = JSON.parse(readFileSync(join(target, 'vercel.json'), 'utf8')) as { rewrites: unknown[] };
  assert.deepEqual(rules.rewrites, [{ source: '/(.*)', destination: '/index.html' }]);
});

test('packing refuses a build with source maps', async () => {
  const cwd = folder();
  mkdirSync(join(cwd, 'dist'));
  writeFileSync(join(cwd, 'dist/index.html'), PAGE);
  writeFileSync(join(cwd, 'dist/app.js.map'), '{}');
  const result = await run('pack-site.ts', [join(folder(), 'out')], cwd);
  assert.notEqual(result.code, 0);
  assert.match(result.output, /source maps/);
});
