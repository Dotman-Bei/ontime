/** The shared look of the film's cards and captions: the app's own colours and fonts. */
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = dirname(dirname(fileURLToPath(import.meta.url)));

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
