/**
 * Cuts the recorded take into scenes, adds the cards, the voice and the captions, and sets loudness.
 *
 *   node demo/journey.mjs record       the take
 *   node demo/cards.mjs record         the still cards
 *   <kokoro venv>/python demo/narrate.py
 *   node demo/assemble.mjs             writes demo/out/record/ontime-demo.mp4
 *
 * The app footage is never sped up, and the scene with the two returns is one uncut piece of the take.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { page as sheet } from './page.mjs';

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const out = join(repo, 'demo', 'out', 'record');
const work = join(out, 'work');
mkdirSync(work, { recursive: true });
const FPS = 30;

const take = JSON.parse(readFileSync(join(out, 'take.json'), 'utf8'));
const voice = JSON.parse(readFileSync(join(out, 'voice', 'voice.json'), 'utf8'));
const zero = take.frames[0].atMs;
const at = (name) => (take.marks.find((mark) => mark.name === name).atMs - zero) / 1000;

const ffmpeg = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { cwd: work });
const onFrame = (seconds) => Math.round(seconds * FPS) / FPS;

// 1. The whole take as one constant-rate video. A still screen sends no frames, so each frame is held until the next.
const list = take.frames.map((frame, index) => {
  const next = take.frames[index + 1]?.atMs ?? zero + at('done') * 1000;
  return `file '../frames/${frame.file}'\nduration ${((next - frame.atMs) / 1000).toFixed(3)}`;
});
list.push(`file '../frames/${take.frames.at(-1).file}'`);
writeFileSync(join(work, 'frames.txt'), list.join('\n'));
ffmpeg([
  '-f', 'concat', '-safe', '0', '-i', 'frames.txt',
  '-vf', `scale=in_range=pc:out_range=tv,format=yuv420p,fps=${FPS}`,
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', 'app.mp4',
]);

// 2. Where each scene comes from, how long it runs and when each sentence starts.
// The stubs' tear-off starts a moment before the script notices it: these two times were read off the frames.
const RETURNS = { first: 56.25, second: 81.35 };
const chain = (scene, start, gap = 0.3) => {
  let time = start;
  return voice[scene].map((line) => {
    const placed = { ...line, start: time };
    time += line.seconds + gap;
    return placed;
  });
};
const spoken = (placed) => placed.at(-1).start + placed.at(-1).seconds;

const card = (id, name, least, captionY) => {
  const lines = chain(id, 0.4);
  return { id, card: name, lines, seconds: Math.max(least, spoken(lines) + 0.6), captionY };
};
const app = (id, from, least, captionY, lines = chain(id, 0.3), captionWidth = 1400) => ({
  id, from, lines, seconds: Math.max(least, spoken(lines) + 0.4), captionY, captionWidth,
});

const s2 = app('S2', 0.5, 10, 890);
const s3 = app('S3', 0.5 + s2.seconds, 12, 890);
const s5 = app('S5', at('lock tapped') - 0.5, 8, 900);

// S7: the first sentence sets the scene, the second lands on the first return, the sixth on the second.
const s7from = RETURNS.first - 4;
const [opening] = chain('S7', 0.4);
const rest = voice.S7.slice(1);
let time = RETURNS.first - s7from + 0.4;
const s7lines = [opening, ...rest.map((line) => {
  // A breath after the point about Fiber, then the remark about approval, well before the second return.
  if (line.text.startsWith('Nobody had')) time += 1.7;
  if (line.text.startsWith('And there')) {
    if (time - 0.3 > RETURNS.second - s7from - 1.5) throw new Error('S7: the voice runs into the second return');
    time = Math.max(time, RETURNS.second - s7from + 0.4);
  }
  const placed = { ...line, start: time };
  time += line.seconds + 0.3;
  return placed;
})];
// S7 runs straight into S8, so the picture from the first return to "Collected" never jumps.
const s8from = at('ready tapped') - 0.9;
const s7 = { id: 'S7', from: s7from, lines: s7lines, seconds: s8from - s7from, captionY: 900, captionWidth: 1400 };

// S8: the word "Collected" is spoken as the button is tapped.
const [ready, collected] = voice.S8;
const word = collected.words.find((entry) => entry.text === 'Collected').start;
const s8lines = [
  { ...ready, start: 0.3 },
  { ...collected, start: Math.max(0.3 + ready.seconds + 0.25, at('collected tapped') - s8from - word) },
];
const s8 = app('S8', s8from, 13.5, 900, s8lines);
const s10 = app('S10', at('receipt') + 1.2, 8, 940, chain('S10', 0.3), 780);

const scenes = [
  card('S1', 'title', 7, 900),
  s2,
  s3,
  card('S4', 'proof-before', 10, 960),
  s5,
  card('S6', 'proof-locked', 14, 960),
  s7,
  s8,
  card('S9', 'proof-after', 14, 960),
  s10,
  card('S11', 'limits', 15, 930),
  card('S12', 'outro', 5, 940),
].map((scene) => ({ ...scene, seconds: onFrame(scene.seconds) }));

for (const scene of scenes) {
  const late = scene.lines.at(-1);
  if (late.start + late.seconds > scene.seconds + 0.01) throw new Error(`${scene.id}: the voice runs past the scene`);
}

// 3. Captions: a sentence, or its clauses when it is long, each shown while it is spoken.
const LONGEST = 62;
function captions(line, longest) {
  const clauses = line.text.split(/(?<=[,:])\s+/);
  const stops = line.words.filter((entry) => entry.text === ',' || entry.text === ':');
  if (stops.length !== clauses.length - 1) return [{ text: line.text, from: 0, to: line.seconds }];
  const parts = [];
  clauses.forEach((text, index) => {
    const from = index === 0 ? 0 : stops[index - 1].end;
    const to = index === clauses.length - 1 ? line.seconds : stops[index].end;
    const last = parts.at(-1);
    if (last && last.text.length + text.length + 1 <= longest) Object.assign(last, { text: `${last.text} ${text}`, to });
    else parts.push({ text, from, to });
  });
  return parts;
}

const browser = await chromium.launch();
const view = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

async function captionImage(file, text, y, width) {
  const html = sheet(
    `<p>${escape(text)}</p>`,
    `body { background: transparent; padding: 0 }
     p { position: absolute; left: 50%; top: ${y}px; transform: translate(-50%, -50%); width: max-content;
         max-width: ${width}px; text-align: center; padding: 12px 30px; border-radius: 12px;
         background: rgba(41, 33, 30, .93); color: #fff; font-size: 38px; line-height: 1.3; text-wrap: balance }`,
  );
  writeFileSync(join(work, 'caption.html'), html);
  await view.goto(`file:///${join(work, 'caption.html').replaceAll('\\', '/')}`);
  await view.evaluate(() => document.fonts.ready);
  await view.screenshot({ path: join(work, file), omitBackground: true });
}

// 4. One file per scene: picture, captions on top, voice underneath.
const timeline = [];
let clock = 0;
for (const scene of scenes) {
  const shown = [];
  for (const line of scene.lines) {
    for (const part of captions(line, LONGEST)) {
      shown.push({ text: part.text, from: line.start + part.from, to: line.start + part.to });
    }
  }
  const inputs = scene.card
    ? ['-loop', '1', '-framerate', String(FPS), '-i', `../cards/${scene.card}.png`]
    : ['-ss', scene.from.toFixed(3), '-i', 'app.mp4'];
  for (const [index, caption] of shown.entries()) {
    const file = `${scene.id}-caption-${index}.png`;
    await captionImage(file, caption.text, scene.captionY, scene.captionWidth ?? 1400);
    inputs.push('-i', file);
  }
  for (const line of scene.lines) inputs.push('-i', `../voice/${line.file}`);

  const picture = scene.card ? 'scale=in_range=pc:out_range=tv,format=yuv420p' : 'null';
  const filters = [`[0:v]${picture},tpad=stop=-1:stop_mode=clone[v0]`];
  shown.forEach((caption, index) => {
    const window = `between(t,${caption.from.toFixed(3)},${caption.to.toFixed(3)})`;
    filters.push(`[v${index}][${index + 1}:v]overlay=0:0:enable='${window}'[v${index + 1}]`);
  });
  const sounds = scene.lines.map((line, index) => {
    const delay = Math.round(line.start * 1000);
    filters.push(`[${shown.length + 1 + index}:a]aresample=48000,adelay=${delay}:all=1[a${index}]`);
    return `[a${index}]`;
  });
  filters.push(
    `${sounds.join('')}amix=inputs=${sounds.length}:normalize=0,apad,atrim=0:${scene.seconds.toFixed(3)},` +
      'aformat=sample_rates=48000:channel_layouts=stereo[sound]',
  );
  ffmpeg([
    ...inputs,
    '-filter_complex', filters.join(';'),
    '-map', `[v${shown.length}]`, '-map', '[sound]',
    '-frames:v', String(Math.round(scene.seconds * FPS)),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
    '-c:a', 'pcm_s16le', `${scene.id}.mkv`,
  ]);
  timeline.push({ id: scene.id, start: clock, seconds: scene.seconds, from: scene.from ?? null, captions: shown });
  clock += scene.seconds;
  console.log(`${scene.id.padEnd(4)} ${scene.seconds.toFixed(2)}s`);
}
await browser.close();

// 5. Join, then set loudness to −14 LUFS in two passes.
writeFileSync(join(work, 'scenes.txt'), scenes.map((scene) => `file '${scene.id}.mkv'`).join('\n'));
ffmpeg(['-f', 'concat', '-safe', '0', '-i', 'scenes.txt', '-c', 'copy', 'joined.mkv']);
const target = 'loudnorm=I=-14:TP=-1.5:LRA=11';
const measure = spawnSync(
  'ffmpeg',
  ['-hide_banner', '-i', 'joined.mkv', '-vn', '-af', `${target}:print_format=json`, '-f', 'null', '-'],
  { cwd: work, encoding: 'utf8' },
);
const m = JSON.parse(measure.stderr.match(/\{[^{}]*"input_i"[^{}]*\}/)[0]);
const final = join(out, 'ontime-demo.mp4');
ffmpeg([
  '-i', 'joined.mkv',
  '-af',
  `${target}:measured_I=${m.input_i}:measured_LRA=${m.input_lra}:measured_TP=${m.input_tp}` +
    `:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`,
  '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', final,
]);
writeFileSync(join(out, 'timeline.json'), JSON.stringify({ seconds: clock, scenes: timeline }, null, 2));
console.log(`${clock.toFixed(1)}s  ${final}`);
