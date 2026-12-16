/** Every refusal a person can meet, in plain words. Pages show `message` as it is. */
export const REFUSALS = {
  invalid_input: 'Please check what you entered.',
  needs_shop: 'Sign up your shop first.',
  needs_purse: 'Open the ticket link again to get your purse.',
  ticket_not_found: "We can't find this ticket.",
  not_your_ticket: 'This ticket belongs to another shop.',
  locked_elsewhere: 'The fee was locked in another browser. Only that browser can do this.',
  wrong_moment: "That isn't possible at this stage of the ticket.",
  too_late_to_lock: 'The ready-by time has passed, so the fee can no longer be locked.',
  lock_too_long: 'This ticket needs the fee locked for more than 13 days. Pick an earlier time.',
  ready_by_in_past: 'The ready-by time has to be in the future.',
  purse_too_small: "Your purse doesn't have enough test money for this fee.",
  channel_not_ready: "The shop's payment channel is still opening. Try again in a few minutes.",
  channel_full: 'This shop has too much locked at the moment. Try again when a ticket has closed.',
  network_unreachable:
    "We can't reach the payment network. Locked money stays locked, and the clock catches up by itself.",
  backend_unreachable:
    "OnTime isn't answering. Locked money stays locked, and the clock catches up by itself.",
} as const;

export type RefusalCode = keyof typeof REFUSALS;

export class Refusal extends Error {
  override readonly name = 'Refusal';
  readonly code: RefusalCode;

  constructor(code: RefusalCode, message: string = REFUSALS[code]) {
    super(message);
    this.code = code;
  }
}
