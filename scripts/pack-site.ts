/**
 * Copies the built public site, and nothing else, to a folder outside this repository.
 * Uploading that folder can't send source files, settings, or commit details.
 *   npm run pack:site
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const BUILT = resolve('dist');
const TARGET = resolve(process.argv[2] ?? join(tmpdir(), 'ontime-site'));

if (!existsSync(join(BUILT, 'index.html'))) throw new Error('Build the site first: npm run build:site');
const files = readdirSync(BUILT, { recursive: true }).map(String);
const maps = files.filter((file) => file.endsWith('.map'));
if (maps.length > 0) throw new Error(`The build has source maps, which would publish the source: ${maps.join(', ')}`);

rmSync(TARGET, { recursive: true, force: true });
mkdirSync(TARGET, { recursive: true });
cpSync(BUILT, TARGET, { recursive: true });

// Every unknown path opens the app, so a shared ticket link reaches our page and not the host's error.
const hosting = { framework: null, rewrites: [{ source: '/(.*)', destination: '/index.html' }] };
writeFileSync(join(TARGET, 'vercel.json'), `${JSON.stringify(hosting, null, 2)}\n`);

console.log(`Ready to upload: ${TARGET}`);
