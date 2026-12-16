import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = (name: string): string => readFileSync(`src/ui/${name}`, 'utf8');

it('is one file that can be dropped by removing one line', () => {
  expect(read('main.tsx').match(/drawing\.css/g)).toHaveLength(1);
});

it('draws only behind the page, so nothing it adds can cover words or catch a tap', () => {
  const layers = read('drawing.css').match(/::(?:before|after)(?:,\s*[^{]+)?\s*\{[^}]*position:[^}]*\}/g) ?? [];
  expect(layers).toHaveLength(2);
  for (const layer of layers) expect(layer).toContain('z-index: -1');
});
