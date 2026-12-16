import { useParams } from 'react-router';
import { CustomerSide } from './customer-side.tsx';
import { TicketGate } from './ticket-gate.tsx';
import { usePageTitle } from './title.ts';

/** /t/:ticketId, the page behind the link a shop sends. */
export function CustomerPage() {
  const { ticketId = '' } = useParams();
  usePageTitle('Your ticket');
  return (
    <TicketGate id={ticketId}>{(ticket, actions) => <CustomerSide ticket={ticket} actions={actions} />}</TicketGate>
  );
}
