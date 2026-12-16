// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { MESSAGES } from '../client/notices.ts';
import { pathTo } from '../client/routes.ts';
import { SLOW, createBrowser } from './testing.tsx';

const stub = (number: number): HTMLElement => screen.getByTestId(`stub-${number}`);
const headline = (): string | null => screen.getByRole('heading', { level: 1 }).textContent;

async function openTicket() {
  const browser = createBrowser();
  const id = await browser.demo();
  browser.open(pathTo.customerTicket(id));
  await screen.findByTestId('lock-fee', {}, SLOW);
  return { ...browser, id };
}

async function lock(): Promise<void> {
  fireEvent.click(screen.getByTestId('lock-fee'));
  await waitFor(() => expect(stub(5).dataset['status']).toBe('locked'), SLOW);
  await waitFor(() => expect(screen.getByTestId('purse-locked').textContent).toBe('₦5,000'), SLOW);
}

it('says what comes back if the job is late, before any money is locked', async () => {
  await openTicket();
  expect(headline()).toBe('Lock the express fee');
  expect(screen.getByText(/₦1,000 comes back to you straight away/)).toBeTruthy();
  expect(screen.getByText("Bimbo Laundry's record starts with its first finished ticket.")).toBeTruthy();
});

it('locks the fee, gets a late stub back, and pays for the rest on collection', async () => {
  const { later } = await openTicket();
  await lock();
  expect(headline()).toBe('Your fee is locked');
  later(31_000);
  await waitFor(() => expect(stub(1).dataset['status']).toBe('returned'), SLOW);
  await waitFor(() => expect(screen.getByTestId('purse-available').textContent).toBe('₦16,000'), SLOW);
  expect(headline()).toBe('This job is late');
  fireEvent.click(screen.getByTestId('collected'));
  await waitFor(() => expect(headline()).toBe('The job is finished'), SLOW);
  expect(stub(5).dataset['status']).toBe('paid');
  expect(screen.getByRole('link', { name: 'See the receipt' })).toBeTruthy();
}, 20_000);

it('lets the customer challenge a false Ready', async () => {
  const { api, id, later } = await openTicket();
  await lock();
  await api.ready(id);
  later(31_000);
  fireEvent.click(await screen.findByTestId('not-ready', {}, SLOW));
  await waitFor(() => expect(stub(1).dataset['status']).toBe('returned'), SLOW);
  expect(screen.queryByTestId('not-ready')).toBeNull();
}, 20_000);

it('explains a ticket made in another browser, and offers both sides', async () => {
  createBrowser().open(pathTo.customerTicket('made-elsewhere'));
  const message = await screen.findByTestId('missing-ticket', {}, SLOW);
  expect(message.textContent).toContain(MESSAGES.ticketNotInThisBrowser.text);
  expect(screen.getByRole('link', { name: 'Try both sides yourself' }).getAttribute('href')).toBe('/both');
});
