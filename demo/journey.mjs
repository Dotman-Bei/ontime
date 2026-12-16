/**
 * Drives one real ticket on the local live app and reads both nodes with `npm run evidence`.
 *
 *   node demo/journey.mjs rehearse   screenshots only, no video
 *   node demo/journey.mjs record     the same journey, saving screen frames for the film
 *
 * Moves about 6 test CKB from the customer node to the shop node. Starts and stops no node or app.
 * Everything it writes goes to demo/out/, which git ignores.
 */
import { exec } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium, expect } from '@playwright/test';

const APP = 'http://127.0.0.1:8787';
const run = promisify(exec);
const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const mode = process.argv[2];
if (mode !== 'rehearse' && mode !== 'record') throw new Error('Say "rehearse" or "record".');
const recording = mode === 'record';
const out = join(repo, 'demo', 'out', mode);

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'frames'), { recursive: true });
mkdirSync(join(out, 'shots'), { recursive: true });

const live = await (await fetch(`${APP}/api/mode`)).json();
if (live.payments !== 'live') throw new Error('The app is not in live mode. Refusing to film a simulation.');

const marks = [];
const frames = [];
const evidence = {};
const trouble = [];
const mark = (name) => {
  marks.push({ name, atMs: Date.now() });
  console.log(`${new Date().toLocaleTimeString()}  ${name}`);
};

async function proof(name) {
  const startedMs = Date.now();
  const { stdout } = await run('npm run evidence', { cwd: repo, encoding: 'utf8' });
  evidence[name] = { startedMs, finishedMs: Date.now(), text: stdout.trim() };
  console.log(stdout.trim());
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on('pageerror', (error) => trouble.push(error.message));

const stub = (number) => page.getByTestId(`stub-${number}`);
const shot = (name) => page.screenshot({ path: join(out, 'shots', `${name}.png`) });
const pause = (ms) => page.waitForTimeout(recording ? ms : 400);

try {
  if (recording) {
    // A pointer and an outline, so a viewer can see each tap. Drawn by Playwright, not by the app.
    await page.screencast.showActions({
      cursor: 'pointer',
      duration: 900,
      style: { title: 'display: none', highlight: 'outline: 4px solid #eb5c14; outline-offset: 3px' },
    });
    await page.screencast.start({
      quality: 100,
      size: { width: 1920, height: 1080 },
      onFrame: ({ data }) => {
        const file = `${String(frames.length).padStart(6, '0')}.jpg`;
        frames.push({ file, atMs: Date.now() });
        writeFileSync(join(out, 'frames', file), data);
      },
    });
  }

  mark('start page');
  await page.goto(`${APP}/both`);
  await expect(page.getByTestId('mode-notice')).toContainText('Real Fiber payments');
  await expect(page.getByTestId('start-demo')).toBeVisible();
  await shot('01-start');
  await pause(9000);

  mark('make ticket');
  await page.getByTestId('start-demo').click();
  await expect(page.getByTestId('lock-fee')).toBeVisible({ timeout: 6 * 60_000 });
  await expect(page.getByTestId('purse-available')).toContainText('₦');
  mark('ticket open');
  await shot('02-ticket-open');
  await proof('before');
  await pause(12000);

  mark('lock tapped');
  await page.getByTestId('lock-fee').click();
  await expect(stub(5)).toHaveAttribute('data-status', 'locked', { timeout: 60_000 });
  mark('five locked');
  await shot('03-locked');
  await pause(2000);
  await proof('locked');

  await expect(stub(1)).toHaveAttribute('data-status', 'returned', { timeout: 60_000 });
  mark('stub 1 returned');
  await shot('04-stub-1');

  await expect(stub(2)).toHaveAttribute('data-status', 'returned', { timeout: 60_000 });
  mark('stub 2 returned');
  await shot('05-stub-2');
  await pause(7500);

  mark('ready tapped');
  await page.getByTestId('ready').click();
  await expect(page.getByTestId('not-ready')).toBeVisible({ timeout: 20_000 });
  for (const number of [3, 4, 5]) await expect(stub(number)).toHaveAttribute('data-status', 'locked');
  await shot('06-ready');
  await pause(4500);

  mark('collected tapped');
  await page.getByTestId('collected').click();
  for (const number of [3, 4, 5]) {
    await expect(stub(number)).toHaveAttribute('data-status', 'paid', { timeout: 60_000 });
  }
  mark('three paid');
  await expect(stub(1)).toHaveAttribute('data-status', 'returned');
  await expect(stub(2)).toHaveAttribute('data-status', 'returned');
  await expect(page.getByTestId('shop-earned')).toContainText('₦3,000');
  await shot('07-paid');
  await pause(5000);
  await proof('after');

  mark('receipt');
  await page.getByRole('link', { name: 'See the receipt' }).first().click();
  await expect(page).toHaveURL(/\/receipt$/);
  await expect(page.getByRole('heading').first()).toBeVisible();
  await page.waitForTimeout(1500);
  await shot('08-receipt');
  await pause(9000);

  if (trouble.length) throw new Error(`The page crashed: ${trouble.join(' | ')}`);
  mark('done');
} finally {
  if (recording) await page.screencast.stop();
  await browser.close();
  writeFileSync(join(out, 'take.json'), JSON.stringify({ mode, marks, evidence, frames, trouble }, null, 2));
}
