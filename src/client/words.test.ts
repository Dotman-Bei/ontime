import { describe, expect, it } from 'vitest';
import { REFUSALS } from '../core/errors.ts';
import { LIMITATIONS, MESSAGES, NOTICES, TAGLINE, TRUST_POINTS, missingTicket, modeNotice } from './notices.ts';
import { previewReturns } from './preview.ts';
import { pathTo, ticketLink } from './routes.ts';
import { STUB_WORDS, TICKET_WORDS, formatTimeLeft, promise, stubReason } from './words.ts';

describe('the words people read', () => {
  it('never use the words the spec rules out', () => {
    const strings = (value: unknown): string[] =>
      typeof value === 'string' ? [value] : Object.values(value as object).flatMap(strings);
    const reasons = ['late', 'collected', 'waiting_over', 'lock_failed', 'lock_ended'] as const;
    const everything = strings([
      REFUSALS,
      LIMITATIONS,
      MESSAGES,
      NOTICES,
      TAGLINE,
      TRUST_POINTS,
      STUB_WORDS,
      TICKET_WORDS,
      reasons.map((reason) => stubReason({ reason })),
    ]).join(' ');
    for (const word of ['escrow', 'wallet', 'invoice', 'hash', 'failed']) {
      expect(everything.toLowerCase()).not.toContain(word);
    }
  });

  it('call payments simulated until a backend says they are real', () => {
    expect(modeNotice(null)).toBe(NOTICES.simulated);
    expect(modeNotice({ payments: 'simulated', runsIn: 'backend', keepsData: true })).toBe(NOTICES.simulated);
    expect(modeNotice({ payments: 'live', runsIn: 'backend', keepsData: true })).toBe(NOTICES.testnet);
  });

  it('explain a missing ticket by where the site runs', () => {
    const here = missingTicket({ payments: 'simulated', runsIn: 'browser', keepsData: true });
    expect(here.title).toBe("This ticket isn't in this browser");
    expect(here.action.to).toBe('/both');
    expect(missingTicket({ payments: 'live', runsIn: 'backend', keepsData: true }).action.to).toBe('/');
  });

  it('say what comes back if the job is late', () => {
    expect(promise({ stubNaira: 1000, schedule: { kind: 'real', readyByMs: 0, interval: 'hour' } })).toBe(
      "If it isn't ready on time, ₦1,000 comes back to you straight away, and again after every hour.",
    );
  });

  it('say which role CKB plays', () => {
    expect(LIMITATIONS.join(' ')).toContain('opening and funding the payment channels');
  });

  it.each([
    [0, '0 s'],
    [14_000, '14 s'],
    [129_000, '2 min 09 s'],
    [3_900_000, '1 h 05 min'],
    [90_000_000, '1 d 01 h'],
  ])('write %i ms as %s', (ms, text) => {
    expect(formatTimeLeft(ms)).toBe(text);
  });
});

it('previews every return before the ticket is made', () => {
  const steps = previewReturns({ feeNaira: 5000, schedule: { kind: 'demo' } });
  expect(steps.map((step) => step.shopKeepsNaira)).toEqual([4000, 3000, 2000, 1000, 0]);
  expect(steps[1]?.when).toBe('55 s after the fee is locked');
  const readyByMs = Date.parse('2026-12-17T15:00:00Z');
  const real = previewReturns({ feeNaira: 5000, schedule: { kind: 'real', readyByMs, interval: 'day' } });
  expect(real[2]?.atMs).toBe(readyByMs + 2 * 86_400_000);
});

it('builds links that survive odd ids', () => {
  expect(ticketLink('abc', 'https://example.test')).toBe('https://example.test/t/abc');
  expect(pathTo.receipt('a/b')).toBe('/t/a%2Fb/receipt');
});
