import { clockFor, returnTimeMs } from '../core/clock.ts';
import type { NewTicketInput } from '../core/types.ts';
import { STUBS_PER_TICKET } from '../core/types.ts';
import { formatMoment, formatTimeLeft } from './words.ts';
import type { ReturnStep } from './words.ts';

/** What goes back when, shown while the shop fills in a new ticket. */
export function previewReturns(input: Pick<NewTicketInput, 'feeNaira' | 'schedule'>): ReturnStep[] {
  const demo = input.schedule.kind === 'demo';
  const clock = clockFor(input.schedule, 0);
  const stubNaira = input.feeNaira / STUBS_PER_TICKET;
  return Array.from({ length: STUBS_PER_TICKET }, (_, index) => {
    const stub = index + 1;
    const atMs = returnTimeMs(clock, stub);
    return {
      stub,
      atMs: demo ? null : atMs,
      when: demo ? `${formatTimeLeft(atMs)} after the fee is locked` : formatMoment(atMs),
      returnedNaira: stub * stubNaira,
      shopKeepsNaira: input.feeNaira - stub * stubNaira,
    };
  });
}
