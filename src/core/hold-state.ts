import type { HoldState } from './ports.ts';

/**
 * Where a stub's money is, from its invoice on the shop node and its payment on the customer node.
 * The payment is read first: `Failed` means the money is back, whatever the invoice still says.
 */
export function holdState(invoice: string | null, payment: string | null): HoldState {
  if (payment === 'Failed') return 'returned';
  if (payment === 'Success') return 'paid';
  switch (invoice) {
    case null:
      return 'absent';
    case 'Paid':
      return 'being_paid';
    case 'Cancelled':
    case 'Expired':
      return payment === null ? 'returned' : 'going_back';
    case 'Received':
      return 'locked';
    default:
      return payment === null ? 'unsent' : 'sending';
  }
}
