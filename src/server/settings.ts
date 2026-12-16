export interface Settings {
  driver: 'live' | 'simulated';
  customerUrl: string;
  shopUrl: string;
  shopPeer: string;
  host: string;
  port: number;
  dbFile: string;
}

/** Reads the settings named in `.env.example`. Only the driver has no default. */
export function readSettings(env: Record<string, string | undefined>): Settings {
  const driver = env['FIBER_DRIVER'];
  if (driver !== 'live' && driver !== 'simulated') {
    throw new Error('Set FIBER_DRIVER to "live" or "simulated". See .env.example.');
  }
  const port = Number(env['ONTIME_PORT'] ?? 8787);
  if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new Error('ONTIME_PORT is not a port number.');
  return {
    driver,
    customerUrl: env['CUSTOMER_NODE_URL'] ?? 'http://127.0.0.1:8227',
    shopUrl: env['SHOP_NODE_URL'] ?? 'http://127.0.0.1:8237',
    shopPeer: env['SHOP_NODE_PEER'] ?? '/ip4/127.0.0.1/tcp/8238',
    host: env['ONTIME_HOST'] ?? '127.0.0.1',
    port,
    dbFile: env['ONTIME_DB'] ?? './data/ontime.sqlite',
  };
}
