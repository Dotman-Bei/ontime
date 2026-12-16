import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { until } from '../../tests/journey.ts';
import { createMemoryKeyValue } from '../core/key-value.ts';
import { startBackend } from '../server/backend.ts';
import { readSettings } from '../server/settings.ts';
import { createBackendApi, createInBrowserApi } from './api.ts';
import { openBrowserStorage } from './browser.ts';
import { DEMO_SHOP, DEMO_TICKET, startDemo } from './demo.ts';

const WAIT = 9000;
const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
});

/** One visitor's browser on the public site, with a clock the test can push. */
function openBrowser(storage = createMemoryKeyValue()) {
  let ahead = 0;
  const api = createInBrowserApi({ storage, keepsData: true }, () => Date.now() + ahead);
  stops.push(api.stop);
  return { api, storage, push: (ms: number) => void (ahead += ms) };
}

describe('the public site, inside one browser', () => {
  it('walks the whole journey with no backend and no node', async () => {
    const { api, push } = openBrowser();
    expect(await api.mode()).toEqual({ payments: 'simulated', runsIn: 'browser', keepsData: true });
    const steps: string[] = [];
    const id = await startDemo(api, (step) => {
      if (steps.at(-1) !== step) steps.push(step);
    });
    expect(steps).toEqual(['signing_up', 'opening_channel', 'writing_ticket']);

    await api.lock(id);
    await until(() => api.ticket(id), (ticket) => ticket.status === 'running', WAIT);
    push(56_000);
    await until(() => api.ticket(id), (ticket) => ticket.returnedNaira === 2000, WAIT);
    await api.collected(id);
    const closed = await until(() => api.ticket(id), (ticket) => ticket.status === 'closed', WAIT);
    expect(closed).toMatchObject({ paidNaira: 3000, outcome: 'late' });
    expect((await api.shop())?.earnedNaira).toBe(3000);
    expect((await api.purse()).availableNaira).toBe(17_000);
    expect((await api.proof(id)).payments).toBe('simulated');
  });

  it('keeps a ticket across a reload, and catches up on what was missed', async () => {
    const first = openBrowser();
    const id = await startDemo(first.api, () => {});
    await first.api.lock(id);
    await until(() => first.api.ticket(id), (ticket) => ticket.status === 'running', WAIT);
    await first.api.stop();
    const reopened = openBrowser(first.storage);
    reopened.push(60_000);
    const ticket = await until(() => reopened.api.ticket(id), (value) => value.returnedNaira === 2000, WAIT);
    expect(ticket.can.collected).toBe(true);
  });

  it('still works when the browser blocks storage, and its locks with it', async () => {
    const denied = () => Promise.reject(new DOMException('denied', 'SecurityError'));
    vi.stubGlobal('navigator', { locks: { request: denied } });
    try {
      const api = createInBrowserApi({ storage: createMemoryKeyValue(), keepsData: false });
      stops.push(api.stop);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const stuck = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('The demo never got started.')), 8000);
      });
      const id = await Promise.race([startDemo(api, () => {}), stuck]).finally(() => clearTimeout(timer));
      await api.lock(id);
      await until(() => api.ticket(id), (ticket) => ticket.status === 'running', WAIT);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('does not know a ticket made in another browser', async () => {
    const [mine, yours] = [openBrowser(), openBrowser()];
    const id = await startDemo(mine.api, () => {});
    await expect(yours.api.ticket(id)).rejects.toMatchObject({ code: 'ticket_not_found' });
  });
});

describe('the local run, through the backend', () => {
  it('works the same way, and makes a new purse when its key is no longer known', async () => {
    const dbFile = join(mkdtempSync(join(tmpdir(), 'ontime-')), 'ontime.sqlite');
    const settings = readSettings({ FIBER_DRIVER: 'simulated', ONTIME_PORT: '0', ONTIME_DB: dbFile });
    const backend = await startBackend(settings, { log: () => {} });
    stops.push(backend.stop);
    const storage = createMemoryKeyValue();
    storage.set('customer-key', 'from.another-database');
    const api = createBackendApi(`${backend.url}/api`, { storage, keepsData: true });

    expect(await api.mode()).toMatchObject({ runsIn: 'backend' });
    expect(await api.shop()).toBeNull();
    expect((await api.purse()).availableNaira).toBe(20_000);
    expect((await api.signUpShop(DEMO_SHOP)).name).toBe('Bimbo Laundry');
    const { id } = await api.createTicket(DEMO_TICKET);
    expect((await api.ticket(id)).can.lock).toBe(true);
    await expect(api.createTicket({ ...DEMO_TICKET, feeNaira: 1 })).rejects.toMatchObject({
      code: 'invalid_input',
      message: 'The smallest express fee is ₦500.',
    });
    await expect(api.ticket('../shop')).rejects.toMatchObject({ code: 'ticket_not_found' });
  });

  it('says so in plain words when the backend is not there', async () => {
    const api = createBackendApi('http://127.0.0.1:9/api', { storage: createMemoryKeyValue(), keepsData: true });
    await expect(api.ticket('x')).rejects.toMatchObject({ code: 'backend_unreachable' });
  });
});

describe('browser storage', () => {
  it('still works, and says so, when the browser blocks storage', () => {
    const blocked = openBrowserStorage(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(blocked.keepsData).toBe(false);
    blocked.storage.set('a', '1');
    expect(blocked.storage.get('a')).toBe('1');
  });
});
