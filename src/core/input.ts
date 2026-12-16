import { z } from 'zod';
import { MAX_WINDOW_MS, clockFor, windowMs } from './clock.ts';
import { Refusal } from './errors.ts';
import { FEE_STEP_NAIRA, MAX_FEE_NAIRA } from './money.ts';
import type { NewTicketInput, Trade } from './types.ts';

const shopSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter your shop name.')
    .max(60, 'Keep the shop name under 60 letters.'),
  trade: z.enum(['laundry', 'tailor', 'other'], 'Pick your trade.'),
});

const ticketSchema = z.object({
  job: z.string().trim().min(1, 'Say what the job is.').max(80, 'Keep the job under 80 letters.'),
  customerName: z
    .string()
    .trim()
    .max(40, "Keep the customer's name under 40 letters.")
    .nullish()
    .transform((name) => name || null),
  feeNaira: z
    .number('Enter the express fee.')
    .int('Enter the express fee.')
    .min(FEE_STEP_NAIRA, 'The smallest express fee is ₦500.')
    .max(MAX_FEE_NAIRA, 'The largest express fee is ₦20,000.')
    .multipleOf(FEE_STEP_NAIRA, 'Use steps of ₦500, such as ₦4,500 or ₦5,000.'),
  schedule: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('demo') }),
    z.object({
      kind: z.literal('real'),
      readyByMs: z.number('Pick the ready-by time.').int(),
      interval: z.enum(['hour', 'half_day', 'day'], 'Pick how often a stub goes back.'),
    }),
  ]),
});

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new Refusal('invalid_input', result.error.issues[0]?.message);
}

export const parseShop = (input: unknown): { name: string; trade: Trade } => parse(shopSchema, input);

export function parseTicket(input: unknown, nowMs: number): NewTicketInput {
  const ticket: NewTicketInput = parse(ticketSchema, input);
  if (ticket.schedule.kind === 'real' && ticket.schedule.readyByMs <= nowMs) {
    throw new Refusal('ready_by_in_past');
  }
  if (windowMs(clockFor(ticket.schedule, nowMs), nowMs) > MAX_WINDOW_MS) {
    throw new Refusal('lock_too_long');
  }
  return ticket;
}
