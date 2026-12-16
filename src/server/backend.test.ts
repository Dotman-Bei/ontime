import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startFakeNodes } from '../../tests/fake-fiber-nodes.ts';
import { createVisitor, until } from '../../tests/journey.ts';
import type { PurseView, ShopView, TicketView } from '../core/views.ts';
import { startBackend } from './backend.ts';
import { readSettings } from './settings.ts';
import type { Settings } from './settings.ts';

const DEMO = { job: 'Bag of laundry', feeNaira: 5000, schedule: { kind: 'demo' } };
const WAIT = 8000;
const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0).reverse()) await stop();
});

const newFolder = (): string => mkdtempSync(join(tmpdir(), 'ontime test '));

/** The backend on real HTTP, talking to fake nodes on real HTTP, with a clock the test can push. */
async function open(dbFile = join(newFolder(), 'ontime.sqlite')) {
  const nodes = await startFakeNodes({ channel: 'ready' });
  let ahead = 0;
  const now = () => Date.now() + ahead;
  const lines: string[] = [];
  const settings: Settings = {
    ...readSettings({ FIBER_DRIVER: 'live', ONTIME_PORT: '0', ONTIME_DB: dbFile }),
    customerUrl: nodes.customerUrl,
    shopUrl: nodes.shopUrl,
  };
  const start = () => startBackend(settings, { now, log: (line) => lines.push(line) });
  const backend = await start();
  stops.push(nodes.stop);
  return { nodes, backend, start, lines, push: (ms: number) => void (ahead += ms) };
}

async function lockedTicket(url: string) {
  const both = createVisitor(url);
  await both.signUp('Bimbo Laundry');
  await both.takePurse();
  const { id } = await both.post<TicketView>('/tickets', DEMO);
  await both.post(`/tickets/${id}/lock`);
  const see = () => both.get<TicketView>(`/tickets/${id}`);
  await until(see, (ticket) => ticket.status === 'running', WAIT);
  return { both, id, see };
}

describe('the journey over HTTP, through the real Fiber driver', () => {
  it('returns two stubs and pays three', async () => {
    const { backend, nodes, push } = await open();
    stops.push(backend.stop);
    const { both, id, see } = await lockedTicket(backend.url);

    push(57_000);
    await until(see, (ticket) => ticket.returnedNaira === 2000, WAIT);
    await both.post(`/tickets/${id}/collected`);
    const closed = await until(see, (ticket) => ticket.status === 'closed', WAIT);

    expect(closed).toMatchObject({ returnedNaira: 2000, paidNaira: 3000, outcome: 'late' });
    expect(await both.get<PurseView>('/purse')).toMatchObject({ availableNaira: 17_000 });
    expect((await both.get<ShopView>('/shop')).earnedNaira).toBe(3000);
    const count = (method: string) => nodes.calls.filter((call) => call.method === method).length;
    expect([count('send_payment'), count('cancel_invoice'), count('settle_invoice')]).toEqual([5, 2, 3]);
  });

  it('catches up after a restart', async () => {
    const { backend, start, push } = await open();
    const { id } = await lockedTicket(backend.url);
    await backend.stop();
    push(57_000);
    const again = await start();
    stops.push(again.stop);
    const visitor = createVisitor(again.url);
    const see = () => visitor.get<TicketView>(`/tickets/${id}`);
    const ticket = await until(see, (value) => value.returnedNaira === 2000, WAIT);
    expect(ticket.status).toBe('running');
  });
});

describe('what the backend gives away', () => {
  it('never answers or logs a release secret or a node address', async () => {
    const { backend, nodes, lines } = await open();
    stops.push(backend.stop);
    const { both, id, see } = await lockedTicket(backend.url);
    await both.post(`/tickets/${id}/collected`);
    await until(see, (ticket) => ticket.status === 'closed', WAIT);
    const answers = await Promise.all(
      ['/mode', '/shop', '/purse', `/tickets/${id}`, `/tickets/${id}/proof`].map((path) => both.get(path)),
    );
    const given = JSON.stringify([answers, lines]);
    const secrets = nodes.calls.flatMap((call) =>
      call.method === 'settle_invoice' ? [String(call.params['payment_preimage'])] : [],
    );
    expect(secrets.length).toBe(5);
    for (const hidden of [...secrets.map((secret) => secret.slice(2)), nodes.customerUrl, nodes.shopUrl]) {
      expect(given).not.toContain(hidden);
    }
  });

  it('refuses the wrong person, a missing ticket, bad input and made-up routes', async () => {
    const { backend } = await open();
    stops.push(backend.stop);
    const { id } = await lockedTicket(backend.url);
    const stranger = createVisitor(backend.url);
    await expect(stranger.get('/shop')).rejects.toMatchObject({ status: 401 });
    await stranger.takePurse();
    await expect(stranger.post(`/tickets/${id}/collected`)).rejects.toMatchObject({ status: 403 });
    await expect(stranger.get(`/tickets/${id}/proof`)).rejects.toMatchObject({ status: 403 });
    await expect(stranger.get('/tickets/none')).rejects.toMatchObject({ status: 404 });
    await expect(stranger.post('/shops', { name: '' })).rejects.toMatchObject({ status: 400 });
    await expect(stranger.post('/node_info')).rejects.toMatchObject({ status: 404 });
    await expect(stranger.get('/node_info')).rejects.toMatchObject({ status: 404 });
  });

  it('says the network is unreachable when the nodes are down, and keeps running', async () => {
    const { backend, nodes } = await open();
    stops.push(backend.stop);
    const { id, both } = await lockedTicket(backend.url);
    await nodes.stop();
    stops.shift();
    await expect(both.get(`/tickets/${id}/proof`)).rejects.toMatchObject({ status: 503 });
    expect((await both.get<ShopView>('/shop')).channel).toBe('unreachable');
  });
});

describe('settings and pages', () => {
  it('will not start without knowing whether payments are real', () => {
    expect(() => readSettings({})).toThrow('FIBER_DRIVER');
    expect(readSettings({ FIBER_DRIVER: 'simulated' })).toMatchObject({ host: '127.0.0.1', port: 8787 });
  });

  it('serves the built pages, and the app for any ticket link', async () => {
    const siteDir = join(newFolder(), 'site');
    mkdirSync(siteDir);
    writeFileSync(join(siteDir, 'index.html'), '<title>OnTime</title>');
    const dbFile = join(newFolder(), 'ontime.sqlite');
    const settings = readSettings({ FIBER_DRIVER: 'simulated', ONTIME_PORT: '0', ONTIME_DB: dbFile });
    const backend = await startBackend(settings, { siteDir, log: () => {} });
    stops.push(backend.stop);
    for (const path of ['/', '/t/anything']) {
      expect(await (await fetch(backend.url + path)).text()).toContain('OnTime');
    }
    expect((await fetch(`${backend.url}/api/mode`)).headers.get('content-type')).toContain('json');
  });
});
