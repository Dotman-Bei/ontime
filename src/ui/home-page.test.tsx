// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { TAGLINE } from '../client/notices.ts';
import { createBrowser } from './testing.tsx';

it('says the promise and gives a way into each side', () => {
  createBrowser().open('/');
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(TAGLINE);
  expect(screen.getByRole('link', { name: 'Try both sides' }).getAttribute('href')).toBe('/both');
  expect(screen.getByRole('link', { name: 'Open your shop' }).getAttribute('href')).toBe('/shop');
});

it('shows the worked example on real tickets, with nothing a check could mistake for a live one', () => {
  createBrowser().open('/');
  expect(screen.getAllByRole('article', { name: 'Ticket from Bimbo Laundry' })).toHaveLength(3);
  expect(screen.getAllByText('Returned to you')).toHaveLength(2);
  expect(screen.getAllByText('Paid to the shop')).toHaveLength(8);
  expect(screen.queryByTestId('stub-1')).toBeNull();
});
