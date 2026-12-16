// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { LIMITATIONS, NOTICES, TRUST_POINTS } from '../client/notices.ts';
import { SLOW, createBrowser } from './testing.tsx';

it('states every trust point and every limit word for word, once', async () => {
  createBrowser().open('/how-it-works');
  for (const text of [...TRUST_POINTS, ...LIMITATIONS]) expect(screen.getByText(text)).toBeTruthy();
  expect(await screen.findByText(NOTICES.privateCopy, {}, SLOW)).toBeTruthy();
});
