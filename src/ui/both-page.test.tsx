// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { MESSAGES } from '../client/notices.ts';
import { pathTo } from '../client/routes.ts';
import { SLOW, createBrowser } from './testing.tsx';

const stub = (number: number): HTMLElement => screen.getByTestId(`stub-${number}`);
const side = (name: string) => within(screen.getByRole('region', { name }));

it('goes from an empty browser to a finished ticket, with both sides in step', async () => {
  const { open, later } = createBrowser();
  open('/both');
  fireEvent.click(screen.getByTestId('start-demo'));
  fireEvent.click(await screen.findByTestId('lock-fee', {}, SLOW));
  await waitFor(() => expect(stub(5).dataset['status']).toBe('locked'), SLOW);
  later(31_000);
  await waitFor(() => expect(stub(1).dataset['status']).toBe('returned'), SLOW);
  expect(side("The shop's side").getByText('Returned to the customer')).toBeTruthy();
  expect(side("The customer's side").getByText('Returned to you')).toBeTruthy();

  fireEvent.click(screen.getByTestId('ready'));
  await screen.findByTestId('not-ready', {}, SLOW);
  const collected = screen.getByTestId<HTMLButtonElement>('collected');
  await waitFor(() => expect(collected.disabled).toBe(false), SLOW);
  fireEvent.click(collected);
  await waitFor(() => expect(stub(5).dataset['status']).toBe('paid'), SLOW);
  await waitFor(() => expect(screen.getByTestId('shop-earned').textContent).toBe('₦4,000'), SLOW);
  await waitFor(() => expect(screen.getByTestId('purse-available').textContent).toBe('₦16,000'), SLOW);
  expect(await screen.findByRole('link', { name: 'Start again with a new ticket' }, SLOW)).toBeTruthy();
}, 30_000);

it('lets a phone switch between the two sides', async () => {
  const browser = createBrowser();
  browser.open(pathTo.both(await browser.demo()));
  const shop = await screen.findByRole('button', { name: 'The shop' }, SLOW);
  expect(screen.getByRole('button', { name: 'The customer' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(shop);
  expect(shop.getAttribute('aria-pressed')).toBe('true');
});

it('explains a ticket made in another browser', async () => {
  createBrowser().open(pathTo.both('made-elsewhere'));
  const message = await screen.findByTestId('missing-ticket', {}, SLOW);
  expect(message.textContent).toContain(MESSAGES.ticketNotInThisBrowser.title);
});
