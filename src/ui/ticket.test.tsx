// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { OnTimeProvider, useTicket } from '../client/hooks.tsx';
import { NOTICES } from '../client/notices.ts';
import { SLOW, createBrowser } from './testing.tsx';
import { Ticket } from './ticket.tsx';
import type { Side } from './ticket.tsx';

function Live({ id, side, main = true }: { id: string; side: Side; main?: boolean }) {
  const look = useTicket(id);
  return look.state === 'shown' ? <Ticket ticket={look.ticket} side={side} main={main} /> : null;
}

async function showDemo(side: Side) {
  const browser = createBrowser();
  const id = await browser.demo();
  render(
    <OnTimeProvider api={browser.api}>
      <Live id={id} side={side} />
      <Live id={id} side="shop" main={false} />
    </OnTimeProvider>,
  );
  await screen.findByTestId('stub-5', {}, SLOW);
  return { ...browser, id };
}

const stub = (number: number): HTMLElement => screen.getByTestId(`stub-${number}`);

it('shows the job, the fee and five stubs, each with words and not only a colour', async () => {
  await showDemo('customer');
  const [ticket] = screen.getAllByRole('article', { name: 'Ticket from Bimbo Laundry' });
  if (!ticket) throw new Error('no ticket');
  expect(within(ticket).getByText('Bag of laundry, express return')).toBeTruthy();
  expect(within(ticket).getByText('₦5,000')).toBeTruthy();
  expect(within(ticket).getByText('30 s after the fee is locked')).toBeTruthy();
  expect(within(ticket).getAllByRole('listitem')).toHaveLength(5);
  expect(stub(1).textContent).toContain('₦1,000');
  expect(stub(1).textContent).toContain('Not locked yet');
  expect(screen.getByTestId('demo-notice').textContent).toBe(NOTICES.demoClock);
});

it('follows the stubs back to the customer, and says so aloud', async () => {
  const { api, id, later } = await showDemo('customer');
  await api.lock(id);
  await waitFor(() => expect(stub(5).dataset['status']).toBe('locked'), SLOW);
  expect(screen.getAllByText('Due in').length).toBeGreaterThan(0);
  later(31_000);
  await waitFor(() => expect(stub(1).dataset['status']).toBe('returned'), SLOW);
  expect(stub(1).textContent).toContain('Returned to you');
  expect(stub(2).dataset['status']).toBe('locked');
  expect(screen.getAllByText('Next stub goes back in').length).toBeGreaterThan(0);
  await waitFor(() => expect(screen.getByText('Stub 1: Returned to you.')).toBeTruthy(), SLOW);
});

it('uses the words of the side that is looking', async () => {
  const { api, id } = await showDemo('shop');
  await api.lock(id);
  await waitFor(() => expect(stub(1).textContent).toContain('Locked for you'), SLOW);
});
