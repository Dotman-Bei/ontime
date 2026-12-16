import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import type { Page } from '@playwright/test';
import { build, preview } from 'vite';

/**
 * Opens every page of the built site on a phone and a laptop, plays one ticket to its end, and saves a picture
 * of each. It fails if a page crashes, is wider than its screen, has a control too small to tap, or draws an
 * amount in a font that lacks the naira sign.
 */
const FOLDER = 'docs/design/build';
const PHONE = { width: 360, height: 740 };
const LAPTOP = { width: 1280, height: 720 };
const DESK = { width: 1440, height: 900 };

const problems: string[] = [];

/** Links, buttons and fields that are too low for a finger. Radio buttons sit in a label that is tall enough. */
const tooSmall = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('a, button, summary, input:not([type=radio])')]
      .filter((control) => control.checkVisibility() && !control.matches('.skip'))
      .filter((control) => Math.round(control.getBoundingClientRect().height) < 44)
      .map((control) => `${control.tagName} "${control.textContent || control.id}"`),
  );

/** The headline font has no naira sign, so the browser would quietly borrow one from another font. */
async function amountsInHeadlineFont(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const bad: string[] = [];
    while (walker.nextNode()) {
      const { textContent, parentElement } = walker.currentNode;
      if (!textContent?.includes('₦') || !parentElement) continue;
      if (getComputedStyle(parentElement).fontFamily.startsWith('"Radio Canada')) bad.push(textContent);
    }
    return bad;
  });
}

async function shoot(page: Page, name: string, size: { width: number; height: number }, whole = true): Promise<void> {
  await page.setViewportSize(size);
  await page.evaluate(() => document.fonts.ready);
  // Long enough for the one-off colour changes to finish.
  await page.waitForTimeout(400);
  const where = `${name} at ${size.width}`;
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  if (width > size.width) problems.push(`${where}: the page is ${width} pixels wide`);
  for (const control of await tooSmall(page)) problems.push(`${where}: too small to tap: ${control}`);
  for (const words of await amountsInHeadlineFont(page)) problems.push(`${where}: amount in the headline font: ${words}`);
  await page.screenshot({ path: `${FOLDER}/${name}-${size.width}.png`, fullPage: whole });
}

async function both(page: Page, name: string): Promise<void> {
  await shoot(page, name, PHONE);
  await shoot(page, name, DESK);
}

mkdirSync(FOLDER, { recursive: true });
await build({ logLevel: 'error' });
const site = await preview({ preview: { host: '127.0.0.1', port: 4174, strictPort: true }, logLevel: 'error' });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ baseURL: 'http://127.0.0.1:4174', viewport: LAPTOP });
  page.on('pageerror', (error) => problems.push(`${page.url()}: ${error.message}`));

  await page.goto('/');
  await both(page, 'home');
  await page.goto('/how-it-works');
  await both(page, 'how-it-works');
  await page.goto('/shop');
  await page.getByLabel('Shop name').waitFor();
  await both(page, 'shop-sign-up');

  await page.goto('/both');
  await both(page, 'both-start');
  await page.getByTestId('start-demo').click();
  await page.getByTestId('lock-fee').waitFor();
  const id = page.url().split('/').at(-1) ?? '';

  await page.goto(`/t/${id}`);
  await page.getByTestId('lock-fee').waitFor();
  await both(page, 'customer-open');
  await page.goto(`/shop/t/${id}`);
  await page.getByRole('button', { name: 'Copy link' }).waitFor();
  await both(page, 'shop-ticket-open');

  await page.goto(`/both/${id}`);
  await page.getByTestId('lock-fee').click();
  await page.locator('[data-testid="stub-1"][data-status="returned"]').waitFor({ timeout: 60_000 });
  await shoot(page, 'both-late', LAPTOP, false);
  await shoot(page, 'both-late', PHONE);
  // The film needs both tickets, the buttons and both balances on one laptop screen.
  await page.setViewportSize(LAPTOP);
  const moneyEnds = await page
    .getByTestId('purse-available')
    .evaluate((amount) => amount.getBoundingClientRect().bottom + window.scrollY);
  if (moneyEnds > LAPTOP.height) problems.push(`both-late: the balances end at ${moneyEnds}, below the screen`);

  await page.goto(`/t/${id}`);
  await page.getByTestId('collected').waitFor();
  await both(page, 'customer-late');
  await page.getByTestId('collected').click();
  await page.locator('[data-testid="stub-5"][data-status="paid"]').waitFor();
  await page.goto(`/both/${id}`);
  await page.getByRole('link', { name: 'Start again with a new ticket' }).waitFor();
  await shoot(page, 'both-finished', LAPTOP);

  await page.goto(`/t/${id}/receipt`);
  await page.getByRole('heading', { name: 'Receipt' }).waitFor();
  await both(page, 'receipt');
  await page.goto('/shop');
  await page.getByRole('heading', { name: 'Tickets' }).waitFor();
  await both(page, 'shop');
  await page.goto('/shop/new');
  await page.getByLabel('What is it?').waitFor();
  await both(page, 'new-ticket');
  await page.goto('/t/made-in-another-browser');
  await page.getByTestId('missing-ticket').waitFor();
  await both(page, 'missing-ticket');
} finally {
  await browser.close();
  await site.close();
}

for (const problem of problems) console.error(problem);
console.log(problems.length === 0 ? 'PASS: every page fits, and its picture is saved' : 'FAIL');
process.exitCode = problems.length === 0 ? 0 : 1;
