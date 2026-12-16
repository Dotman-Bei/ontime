import { existsSync } from 'node:fs';
import { startBackend } from './backend.ts';
import { readSettings } from './settings.ts';

const settings = readSettings(process.env);
const siteDir = existsSync('dist-live/index.html') ? 'dist-live' : undefined;
const backend = await startBackend(settings, siteDir ? { siteDir } : {});

console.log(`OnTime is at ${backend.url}`);
console.log(
  settings.driver === 'live'
    ? 'Payments: real Fiber payments on testnet, through your two nodes.'
    : 'Payments: simulated.',
);
if (!siteDir) console.log('Pages are not built yet, so only /api answers. Run: npm run build:live');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void backend.stop().then(() => process.exit(0)));
}
