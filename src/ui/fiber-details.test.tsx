// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { pathTo } from '../client/routes.ts';
import { SLOW, createBrowser } from './testing.tsx';

it('shows each stub on Fiber and both balances, only once it is opened', async () => {
  const { api, demo, open } = createBrowser();
  const id = await demo();
  await api.lock(id);
  await waitFor(async () => expect((await api.ticket(id)).status).toBe('running'), SLOW);
  open(pathTo.both(id));
  const panel = await screen.findByText('Fiber details', {}, SLOW);
  expect(screen.queryByText('Payment hash')).toBeNull();
  fireEvent.click(panel);
  expect(await screen.findAllByText('Payment hash', {}, SLOW)).toHaveLength(5);
  expect(screen.getAllByText(/^(0x)?[0-9a-f]{64}$/)).toHaveLength(5);
  expect(screen.getAllByText(/CKB locked$/).length).toBeGreaterThan(0);
  expect(screen.getByText(/No Fiber node is behind this site/)).toBeTruthy();
}, 20_000);

it('is on the shop page too, before any fee is locked', async () => {
  const { demo, open } = createBrowser();
  open(pathTo.shopTicket(await demo()));
  expect(await screen.findByText('Fiber details', {}, SLOW)).toBeTruthy();
});

it('stays hidden from someone who only has the link', async () => {
  const { api, demo, open } = createBrowser();
  const id = await demo();
  const viewer = { isShop: false, isCustomer: false, lockedElsewhere: true };
  open(pathTo.customerTicket(id), { ...api, ticket: async () => ({ ...(await api.ticket(id)), viewer }) });
  expect(await screen.findByText(/Only that browser can confirm collection/, {}, SLOW)).toBeTruthy();
  expect(screen.queryByText('Fiber details')).toBeNull();
});
