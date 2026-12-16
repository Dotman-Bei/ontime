// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryKeyValue } from '../core/key-value.ts';
import { createInBrowserApi } from './api.ts';
import {
  OnTimeProvider,
  useCreateTicket,
  useProof,
  usePurse,
  useShop,
  useStartDemo,
  useTicket,
  useTimeLeft,
} from './hooks.tsx';

const SLOW = { timeout: 9000 };
let ahead = 0;
let api: ReturnType<typeof createInBrowserApi>;

beforeEach(() => {
  ahead = 0;
  const browser = { storage: createMemoryKeyValue(), keepsData: true };
  api = createInBrowserApi(browser, () => Date.now() + ahead);
});
afterEach(() => api.stop());

const wrapper = ({ children }: { children: ReactNode }) => (
  <OnTimeProvider api={api}>{children}</OnTimeProvider>
);

/** Both sides on one page, as on /both. */
const useBothSides = (id: string) => ({
  ticket: useTicket(id),
  purse: usePurse(),
  shop: useShop(),
  proof: useProof(id, true),
});

async function startedDemo(): Promise<string> {
  const { result, unmount } = renderHook(() => useStartDemo(), { wrapper });
  let id: string | null = null;
  await act(async () => {
    id = await result.current.start();
  });
  unmount();
  if (!id) throw new Error('the demo did not start');
  return id;
}

describe('both sides of a ticket', () => {
  it('follow the journey without being told to refresh', async () => {
    const id = await startedDemo();
    const { result } = renderHook(() => useBothSides(id), { wrapper });
    const ticket = () => {
      const now = result.current.ticket;
      return now.state === 'shown' ? now.ticket : null;
    };
    await waitFor(() => expect(ticket()?.can.lock).toBe(true), SLOW);
    act(() => result.current.ticket.actions.lock());
    await waitFor(() => expect(ticket()?.status).toBe('running'), SLOW);
    expect(result.current.purse?.lockedNaira).toBe(5000);

    ahead += 56_000;
    await waitFor(() => expect(ticket()?.returnedNaira).toBe(2000), SLOW);
    await waitFor(() => expect(result.current.purse?.availableNaira).toBe(17_000), SLOW);
    act(() => result.current.ticket.actions.collected());
    await waitFor(() => expect(ticket()?.status).toBe('closed'), SLOW);
    await waitFor(() => {
      const { shop } = result.current;
      expect(shop.state === 'shown' && shop.shop.earnedNaira).toBe(3000);
    }, SLOW);
    expect(result.current.proof.proof?.stubs).toHaveLength(5);
  });

  it('explain a refused tap in plain words', async () => {
    const id = await startedDemo();
    const { result } = renderHook(() => useTicket(id), { wrapper });
    await waitFor(() => expect(result.current.state).toBe('shown'), SLOW);
    act(() => result.current.actions.ready());
    await waitFor(() => expect(result.current.actions.refusal).toMatch(/stage of the ticket/), SLOW);
  });
});

it('a ticket that is not in this browser is a state, not an error', async () => {
  const { result } = renderHook(() => useTicket('made-elsewhere'), { wrapper });
  await waitFor(() => expect(result.current.state).toBe('missing'), SLOW);
  expect(result.current).toMatchObject({ message: { title: "This ticket isn't in this browser" } });
});

it('a new shop starts empty, and a bad ticket says what to fix', async () => {
  const { result } = renderHook(() => ({ shop: useShop(), tickets: useCreateTicket() }), { wrapper });
  await waitFor(() => expect(result.current.shop.state).toBe('none'), SLOW);
  act(() => result.current.shop.signUp({ name: 'Ade Tailors', trade: 'tailor' }));
  await waitFor(() => expect(result.current.shop.state).toBe('shown'), SLOW);
  let made: unknown;
  await act(async () => {
    made = await result.current.tickets.create({
      job: 'Agbada',
      customerName: null,
      feeNaira: 700,
      schedule: { kind: 'demo' },
    });
  });
  expect(made).toBeNull();
  await waitFor(() => expect(result.current.tickets.refusal).toMatch(/steps of ₦500/), SLOW);
});

it('counts down on the engine clock, not the device clock', () => {
  vi.useFakeTimers({ now: 5_000_000 });
  try {
    const { result } = renderHook(() => useTimeLeft(1_010_000, { nowMs: 1_000_000 }), { wrapper });
    expect(result.current).toBe(10_000);
    act(() => void vi.advanceTimersByTime(3000));
    expect(result.current).toBe(7000);
    act(() => void vi.advanceTimersByTime(60_000));
    expect(result.current).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
