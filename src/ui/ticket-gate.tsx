import type { ReactNode } from 'react';
import { useTicket } from '../client/hooks.tsx';
import type { TicketActions } from '../client/hooks.tsx';
import type { TicketView } from '../core/views.ts';
import { LoadingSheet, MessageSheet, ProblemSheet } from './messages.tsx';

interface TicketGateProps {
  id: string;
  children: (ticket: TicketView, actions: TicketActions) => ReactNode;
}

/** Shows a page only once its ticket is here, and says plainly why when it isn't. */
export function TicketGate({ id, children }: TicketGateProps) {
  const { actions, ...look } = useTicket(id);
  if (look.state === 'loading') return <LoadingSheet words="Opening the ticket" />;
  if (look.state === 'missing') return <MessageSheet message={look.message} testId="missing-ticket" />;
  if (look.state === 'problem') return <ProblemSheet text={look.text} />;
  return (
    <div className="paper sheet">
      {look.stale && (
        <p className="alert" role="alert">
          {look.stale}
        </p>
      )}
      {children(look.ticket, actions)}
    </div>
  );
}
