// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { pathTo } from '../client/routes.ts';
import { SLOW, createBrowser } from './testing.tsx';

it('signs up a shop, then says what a ticket is for and where the record starts', async () => {
  createBrowser().open('/shop');
  fireEvent.change(await screen.findByLabelText('Shop name', {}, SLOW), { target: { value: 'Ade Stitches' } });
  fireEvent.click(screen.getByLabelText('Tailor'));
  fireEvent.click(screen.getByRole('button', { name: 'Open the shop' }));
  expect(await screen.findByRole('heading', { name: 'Ade Stitches' }, SLOW)).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'No tickets yet' })).toBeTruthy();
  expect(screen.getByText('Your record starts with your first finished ticket.')).toBeTruthy();
});

it('says in plain words why a shop could not be opened', async () => {
  createBrowser().open('/shop');
  fireEvent.change(await screen.findByLabelText('Shop name', {}, SLOW), { target: { value: '   ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Open the shop' }));
  expect((await screen.findByRole('alert', {}, SLOW)).textContent).toMatch(/\w/);
});

it('lists tickets with where they stand, and the record once one is finished', async () => {
  const { api, demo, open } = createBrowser();
  const id = await demo();
  await api.lock(id);
  await waitFor(async () => expect((await api.ticket(id)).status).toBe('running'), SLOW);
  await api.collected(id);
  await waitFor(async () => expect((await api.ticket(id)).status).toBe('closed'), SLOW);
  open('/shop');
  const row = await screen.findByRole('link', { name: /Bag of laundry/ }, SLOW);
  expect(row.getAttribute('href')).toBe(pathTo.shopTicket(id));
  expect(within(row).getByText('Finished')).toBeTruthy();
  expect(within(row).getByText('₦0 returned, ₦5,000 paid')).toBeTruthy();
  expect(screen.getByText('1 of 1')).toBeTruthy();
  expect(screen.getByTestId('shop-earned').textContent).toBe('₦5,000');
}, 30_000);
