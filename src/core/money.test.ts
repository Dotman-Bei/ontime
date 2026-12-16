import { expect, it } from 'vitest';
import { formatCkb, formatNaira, nairaToShannons } from './money.ts';

it('turns a ₦1,000 stub into exactly 2 test CKB', () => {
  expect(nairaToShannons(1000)).toBe(200_000_000n);
});

it('writes amounts for people', () => {
  expect(formatNaira(5000)).toBe('₦5,000');
  expect(formatCkb('1250000000')).toBe('12.5 CKB');
  expect(formatCkb('40000000000')).toBe('400 CKB');
});
