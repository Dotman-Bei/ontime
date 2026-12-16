import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { LIMITATIONS, MESSAGES, NOTICES } from '../src/client/notices.ts';
import { ROUTES } from '../src/client/routes.ts';

const at = (pattern: string): string => pattern.replace(':ticketId', 'made-in-another-browser');
const stub = (page: Page, number: number) => page.getByTestId(`stub-${number}`);

/** Fails a test on any crash in the page or any call that leaves this site. */
function watch(page: Page): string[] {
  const trouble: string[] = [];
  page.on('pageerror', (error) => trouble.push(error.message));
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api') || /^82[23][78]$/.test(url.port)) trouble.push(`called ${url.href}`);
  });
  return trouble;
}

test.describe('every page', () => {
  for (const path of [...Object.values(ROUTES).map(at), '/no/such/page']) {
    test(`${path} says payments are simulated`, async ({ page }) => {
      const trouble = watch(page);
      await page.goto(path);
      await expect(page.getByTestId('mode-notice')).toContainText(NOTICES.simulated);
      await expect(page.getByTestId('mode-notice')).toBeVisible();
      expect(trouble).toEqual([]);
    });
  }
});

test.describe('a ticket link from another browser', () => {
  for (const pattern of [ROUTES.customerTicket, ROUTES.receipt, ROUTES.shopTicket, ROUTES.both]) {
    test(`${pattern} explains why and offers both sides`, async ({ page }) => {
      await page.goto(at(pattern));
      const { title, text, action } = MESSAGES.ticketNotInThisBrowser;
      const message = page.getByTestId('missing-ticket');
      await expect(message).toContainText(title);
      await expect(message).toContainText(text);
      await message.getByRole('link', { name: action.label }).click();
      await expect(page).toHaveURL(/\/both$/);
    });
  }
});

test('one visitor walks the whole journey', async ({ page, browser }) => {
  const trouble = watch(page);
  await page.goto(ROUTES.bothStart);
  await page.getByTestId('start-demo').click();
  await page.getByTestId('lock-fee').click();
  await expect(page.getByTestId('demo-notice')).toContainText(NOTICES.demoClock);
  await expect(stub(page, 5)).toHaveAttribute('data-status', 'locked', { timeout: 15_000 });
  await expect(page.getByTestId('purse-locked')).toContainText('₦5,000');
  await expect(page.getByTestId('purse-available')).toContainText('₦15,000');

  // Real demo timing: 30 seconds to the ready-by time, then 25 to the second stub.
  await expect(stub(page, 1)).toHaveAttribute('data-status', 'returned', { timeout: 40_000 });
  await expect(page.getByTestId('purse-available')).toContainText('₦16,000');
  await expect(stub(page, 2)).toHaveAttribute('data-status', 'returned', { timeout: 40_000 });

  const address = page.url();
  await page.reload();
  await page.getByTestId('collected').click();
  for (const number of [3, 4, 5]) await expect(stub(page, number)).toHaveAttribute('data-status', 'paid');
  await expect(page.getByTestId('shop-earned')).toContainText('₦3,000');
  await expect(page.getByTestId('purse-available')).toContainText('₦17,000');
  expect(trouble).toEqual([]);

  const elsewhere = await (await browser.newContext()).newPage();
  await elsewhere.goto(address);
  await expect(elsewhere.getByTestId('missing-ticket')).toBeVisible();
});

test('a false Ready can be challenged', async ({ page }) => {
  await page.goto(ROUTES.bothStart);
  await page.getByTestId('start-demo').click();
  await page.getByTestId('lock-fee').click();
  await page.getByTestId('ready').click({ timeout: 15_000 });
  await page.waitForTimeout(32_000);
  await expect(stub(page, 1)).toHaveAttribute('data-status', 'locked');
  await page.getByTestId('not-ready').click();
  await expect(stub(page, 1)).toHaveAttribute('data-status', 'returned');
});

test('how it works says what is private, and lists every limit', async ({ page }) => {
  await page.goto(ROUTES.howItWorks);
  await expect(page.getByText(NOTICES.privateCopy)).toBeVisible();
  for (const limit of LIMITATIONS) await expect(page.getByText(limit)).toBeVisible();
});

test('the customer ticket fits a 360-pixel phone', async ({ page }) => {
  await page.goto(ROUTES.bothStart);
  await page.getByTestId('start-demo').click();
  await expect(page.getByTestId('lock-fee')).toBeVisible({ timeout: 15_000 });
  const id = page.url().split('/').at(-1) ?? '';
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(ROUTES.customerTicket.replace(':ticketId', id));
  await expect(page.getByTestId('lock-fee')).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
});
