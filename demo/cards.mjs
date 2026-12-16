/**
 * The film's still pictures: title, node readings, limits, outro.
 *
 *   node demo/cards.mjs rehearse   storyboard stills, from the dry run
 *   node demo/cards.mjs record     the same stills, from the filmed take
 *
 * The node readings are the text `npm run evidence` printed during that run, unchanged.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const mode = process.argv[2] ?? 'record';
const take = JSON.parse(readFileSync(join(repo, 'demo', 'out', mode, 'take.json'), 'utf8'));
const out = join(repo, 'demo', 'out', mode, 'cards');
mkdirSync(out, { recursive: true });

const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const font = (path) => pathToFileURL(join(repo, 'node_modules', path)).href;

export const page = (body, extra = '') => `<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="${font('@fontsource-variable/radio-canada-big/wght.css')}">
<link rel="stylesheet" href="${font('@fontsource-variable/overpass/wght.css')}">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0 }
  body { width: 1920px; height: 1080px; background: #005c00; color: #29211e;
         font: 400 34px/1.4 'Overpass Variable', sans-serif; padding: 40px }
  .sheet { width: 100%; height: 100%; background: #ebebeb; border-radius: 16px; padding: 70px 120px;
           display: flex; flex-direction: column }
  h1 { font: 700 150px/1.05 'Radio Canada Big Variable', sans-serif }
  h2 { font: 700 62px/1.15 'Radio Canada Big Variable', sans-serif }
  .tag { font-size: 52px; color: #117025; margin-top: 18px }
  .soft { color: #453b41 }
  ${extra}
</style>${body}`;

const title = page(
  `<div class="sheet" style="justify-content:center">
     <h1>OnTime</h1>
     <p class="tag">Ready on time, or the express fee comes back.</p>
     <p style="margin-top:56px">Express-job tickets for tailors and laundries, on Fiber Network.</p>
     <p class="soft">A real run on the CKB test network, filmed on the builder's computer.</p>
   </div>`,
);

const reading = (heading, note, text) =>
  page(
    `<div class="sheet" style="padding:44px 80px">
       <h2>${heading}</h2>
       <p class="soft" style="font-size:28px">${note}</p>
       <pre>${escape(text)}</pre>
     </div>`,
    `pre { margin-top: 24px; background: #29211e; color: #f7f7f7; border-radius: 12px; padding: 24px 40px;
           font: 400 23px/1.24 Consolas, monospace; align-self: flex-start; min-width: 1400px }`,
  );
const note = 'Printed by <b>npm run evidence</b> during this run. It reads both Fiber nodes directly, not through the app.';

const limits = page(
  `<div class="sheet">
     <h2>What is simulated or limited</h2>
     <ul>
       <li><b>The public website simulates its payments.</b> This run did not.</li>
       <li><b>Demo clock:</b> 30 seconds to the ready-by time, then 25 seconds per stub.</li>
       <li><b>Example rate:</b> ₦500 = 1 test CKB. All of it is test money.</li>
       <li><b>Both Fiber nodes are the builder's.</b> A real shop would run or host its own.</li>
       <li><b>Purses are custodial.</b> Our service and a shop acting together could cheat a customer.</li>
       <li><b>CKB only opens and funds the channel.</b> There is no CKB script.</li>
     </ul>
   </div>`,
  `ul { margin-top: 44px; list-style: none }
   li { padding: 20px 0; border-bottom: 2px solid #d0d0d0; font-size: 36px }`,
);

const outro = page(
  `<div class="sheet" style="justify-content:center">
     <h1>OnTime</h1>
     <p class="tag">Ready on time, or the express fee comes back.</p>
     <p style="margin-top:64px">Try both sides (simulated payments):</p>
     <p style="font-size:52px;font-weight:700">ontime-tickets.vercel.app/both</p>
     <p class="soft" style="margin-top:56px">Show Me the Use Case · Fiber Network Product Hackathon</p>
   </div>`,
);

const cards = {
  title,
  'proof-before': reading('Before the lock', note, take.evidence.before.text),
  'proof-locked': reading('While the fee is locked', note, take.evidence.locked.text),
  'proof-after': reading('After collection', note, take.evidence.after.text),
  limits,
  outro,
};

const browser = await chromium.launch();
const view = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
for (const [name, html] of Object.entries(cards)) {
  const file = join(out, `${name}.html`);
  writeFileSync(file, html);
  await view.goto(pathToFileURL(file).href);
  await view.evaluate(() => document.fonts.ready);
  const overflow = await view.evaluate(() =>
    [...document.querySelectorAll('.sheet')].some((sheet) => sheet.scrollHeight > sheet.clientHeight),
  );
  if (overflow) console.log(`WARNING: ${name} does not fit on screen`);
  await view.screenshot({ path: join(out, `${name}.png`) });
  console.log(join(out, `${name}.png`));
}
await browser.close();
