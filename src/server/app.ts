import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { Desk, Keys } from '../core/desk.ts';
import { REFUSALS, Refusal } from '../core/errors.ts';
import type { RefusalCode } from '../core/errors.ts';
import { FiberUnreachable } from '../core/ports.ts';
import type { ModeView } from '../core/views.ts';

export const SHOP_KEY_HEADER = 'x-ontime-shop-key';
export const CUSTOMER_KEY_HEADER = 'x-ontime-customer-key';

const STATUS: Partial<Record<RefusalCode, 401 | 403 | 404 | 409 | 503>> = {
  needs_shop: 401,
  needs_purse: 401,
  ticket_not_found: 404,
  not_your_ticket: 403,
  locked_elsewhere: 403,
  wrong_moment: 409,
  too_late_to_lock: 409,
  channel_not_ready: 409,
  channel_full: 409,
  purse_too_small: 409,
  network_unreachable: 503,
};

export interface AppParts {
  desk: Desk;
  mode: ModeView;
  /** Called after a change, so the clock loop looks again at once. */
  poke: () => void;
  /** The built pages, if the backend should serve them too. */
  siteDir?: string;
  logError?: (error: unknown) => void;
}

const keysOf = (c: Context): Keys => ({
  shopKey: c.req.header(SHOP_KEY_HEADER) ?? null,
  customerKey: c.req.header(CUSTOMER_KEY_HEADER) ?? null,
});

const bodyOf = (c: Context): Promise<unknown> => c.req.json<unknown>().catch(() => null);

/** The whole HTTP surface. Each route is one thing a person does; none passes a call to a node. */
export function createApp({ desk, mode, poke, siteDir, logError = console.error }: AppParts): Hono {
  const app = new Hono();
  const api = new Hono();

  api.use(bodyLimit({ maxSize: 10_000 }));
  api.use(async (c, next) => {
    await next();
    c.header('cache-control', 'no-store');
    if (c.req.method === 'POST') poke();
  });

  api.get('/mode', (c) => c.json(mode));
  api.post('/shops', async (c) => c.json(await desk.signUpShop(await bodyOf(c)), 201));
  api.get('/shop', async (c) => c.json(await desk.shop(keysOf(c))));
  api.post('/customers', async (c) => c.json(await desk.createPurse(), 201));
  api.get('/purse', async (c) => c.json(await desk.purse(keysOf(c))));
  api.post('/tickets', async (c) => c.json(await desk.createTicket(await bodyOf(c), keysOf(c)), 201));
  api.get('/tickets/:id', async (c) => c.json(await desk.ticket(c.req.param('id'), keysOf(c))));
  api.post('/tickets/:id/lock', async (c) => c.json(await desk.lock(c.req.param('id'), keysOf(c))));
  api.post('/tickets/:id/ready', async (c) => c.json(await desk.ready(c.req.param('id'), keysOf(c))));
  api.post('/tickets/:id/collected', async (c) =>
    c.json(await desk.collected(c.req.param('id'), keysOf(c))),
  );
  api.post('/tickets/:id/not-ready', async (c) =>
    c.json(await desk.notReady(c.req.param('id'), keysOf(c))),
  );
  api.get('/tickets/:id/proof', async (c) => c.json(await desk.proof(c.req.param('id'), keysOf(c))));

  // Last, so an unknown API path never falls through to the pages.
  api.all('*', (c) => c.json({ code: 'not_found', message: 'There is nothing here.' }, 404));
  api.onError((error, c) => {
    if (error instanceof Refusal) {
      return c.json({ code: error.code, message: error.message }, STATUS[error.code] ?? 400);
    }
    if (error instanceof FiberUnreachable) {
      return c.json({ code: 'network_unreachable', message: REFUSALS.network_unreachable }, 503);
    }
    logError(error);
    return c.json({ code: 'unexpected', message: 'Something went wrong on our side. Please try again.' }, 500);
  });

  app.route('/api', api);
  if (siteDir) {
    app.use('*', serveStatic({ root: siteDir }));
    app.get('*', serveStatic({ root: siteDir, path: 'index.html' }));
  }
  return app;
}
