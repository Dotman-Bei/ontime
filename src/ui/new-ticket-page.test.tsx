// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { SLOW, createBrowser } from './testing.tsx';

async function openForm() {
  const browser = createBrowser();
  await browser.api.signUpShop({ name: 'Ade Stitches', trade: 'tailor' });
  browser.open('/shop/new');
  await screen.findByLabelText('What is it?', {}, SLOW);
  return browser;
}

const write = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};

it('sends a visitor without a shop to open one', async () => {
  createBrowser().open('/shop/new');
  expect((await screen.findByRole('link', { name: 'Open your shop' }, SLOW)).getAttribute('href')).toBe('/shop');
});

it('shows the stub size and what goes back when, as the shop types', async () => {
  await openForm();
  write('On top of your normal price', '10000');
  expect(screen.getByText('Five stubs of ₦2,000 each.')).toBeTruthy();
  expect(screen.getByText(/you keep ₦8,000/)).toBeTruthy();
  fireEvent.click(screen.getByLabelText('The demo clock'));
  expect(screen.getByText('30 s after the fee is locked')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('A real time'));
  write('Ready by', '');
  expect(screen.getByText('Pick a ready-by time to see what goes back when.')).toBeTruthy();
});

it('makes the ticket and opens it, ready to send', async () => {
  await openForm();
  write('What is it?', 'Two agbada, hand finished');
  write("Customer's name, if you want it on the ticket", 'Chidi');
  fireEvent.click(screen.getByRole('button', { name: 'Make the ticket' }));
  expect(await screen.findByRole('heading', { name: 'Send this to your customer' }, SLOW)).toBeTruthy();
  expect(screen.getByText('Two agbada, hand finished')).toBeTruthy();
  expect(screen.getByText('Chidi')).toBeTruthy();
});

it('says why a ticket was refused', async () => {
  await openForm();
  write('What is it?', 'Two agbada, hand finished');
  write('Ready by', '2020-01-01T10:00');
  fireEvent.click(screen.getByRole('button', { name: 'Make the ticket' }));
  expect((await screen.findByRole('alert', {}, SLOW)).textContent).toBe('The ready-by time has to be in the future.');
});
