// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { pathTo } from '../client/routes.ts';
import { SLOW, createBrowser } from './testing.tsx';

const stub = (number: number) => within(screen.getByTestId(`stub-${number}`));

it('shows where every stub went and why, with totals', async () => {
  const { api, demo, later, open } = createBrowser();
  const id = await demo();
  await api.lock(id);
  await waitFor(async () => expect((await api.ticket(id)).status).toBe('running'), SLOW);
  later(31_000);
  await waitFor(async () => expect((await api.ticket(id)).returnedNaira).toBe(1000), SLOW);
  await api.collected(id);
  await waitFor(async () => expect((await api.ticket(id)).status).toBe('closed'), SLOW);

  open(pathTo.receipt(id));
  expect(await screen.findByText('The job was late.', {}, SLOW)).toBeTruthy();
  expect(stub(1).getByText('Returned to you')).toBeTruthy();
  expect(stub(1).getByText('The job was late')).toBeTruthy();
  expect(stub(2).getByText('Paid to the shop')).toBeTruthy();
  expect(stub(2).getByText('The job was collected')).toBeTruthy();
  expect(stub(2).getByRole('time').textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
  expect(screen.getByText('Returned to the customer').nextSibling?.textContent).toBe('₦1,000');
  expect(screen.getByRole('link', { name: 'Back to the ticket' }).getAttribute('href')).toBe(pathTo.customerTicket(id));
}, 30_000);

it('says when the receipt is not final', async () => {
  const { demo, open } = createBrowser();
  open(pathTo.receipt(await demo()));
  expect(await screen.findByText(/isn't final yet/, {}, SLOW)).toBeTruthy();
});

it('explains a ticket made in another browser', async () => {
  createBrowser().open(pathTo.receipt('made-elsewhere'));
  expect(await screen.findByTestId('missing-ticket', {}, SLOW)).toBeTruthy();
});
