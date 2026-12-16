// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { NOTICES } from '../client/notices.ts';
import { pathTo, ticketLink } from '../client/routes.ts';
import { SLOW, createBrowser } from './testing.tsx';

const headline = (): string | null => screen.getByRole('heading', { level: 1 }).textContent;

async function openTicket() {
  const browser = createBrowser();
  const id = await browser.demo();
  browser.open(pathTo.shopTicket(id));
  await screen.findByTestId('stub-1', {}, SLOW);
  return { ...browser, id };
}

it('gives the shop the link to send, and says where it opens', async () => {
  const writeText = vi.fn(() => Promise.resolve());
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  const { id } = await openTicket();
  expect(screen.getByLabelText<HTMLInputElement>("Your customer's link").value).toBe(ticketLink(id));
  expect(await screen.findByText(NOTICES.linkOnlyHere, {}, SLOW)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
  expect(await screen.findByText(/^Copied\./)).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith(ticketLink(id));
  vi.unstubAllGlobals();
});

it('takes the shop from a locked fee to being paid', async () => {
  const { api, id } = await openTicket();
  expect(screen.queryByTestId('ready')).toBeNull();
  await api.lock(id);
  fireEvent.click(await screen.findByTestId('ready', {}, SLOW));
  await waitFor(() => expect(headline()).toBe('Waiting for the customer'), SLOW);
  await api.collected(id);
  await waitFor(() => expect(headline()).toBe('The job is finished'), SLOW);
  await waitFor(() => expect(screen.getByTestId('shop-earned').textContent).toBe('₦5,000'), SLOW);
}, 20_000);

it('tells a late shop how to keep the rest', async () => {
  const { api, id, later } = await openTicket();
  await api.lock(id);
  await screen.findByTestId('ready', {}, SLOW);
  later(31_000);
  await waitFor(() => expect(headline()).toBe('This job is late'), SLOW);
  expect(screen.getByTestId('ready')).toBeTruthy();
}, 20_000);

it('explains a ticket made in another browser', async () => {
  createBrowser().open(pathTo.shopTicket('made-elsewhere'));
  expect(await screen.findByTestId('missing-ticket', {}, SLOW)).toBeTruthy();
});
