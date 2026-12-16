import { useState } from 'react';
import { Link, useParams } from 'react-router';
import type { TicketActions } from '../client/hooks.tsx';
import { ROUTES } from '../client/routes.ts';
import type { TicketView } from '../core/views.ts';
import { CustomerSide } from './customer-side.tsx';
import { FiberDetails } from './fiber-details.tsx';
import { ShopSide } from './shop-side.tsx';
import { TicketGate } from './ticket-gate.tsx';
import { usePageTitle } from './title.ts';
import type { Side } from './ticket.tsx';
import './both.css';

/** /both/:ticketId: the shop's side and the customer's side of one ticket, live. */
export function BothPage() {
  const { ticketId = '' } = useParams();
  usePageTitle('Both sides of one ticket');
  return <TicketGate id={ticketId}>{(ticket, actions) => <Both ticket={ticket} actions={actions} />}</TicketGate>;
}

const NAMES: Record<Side, string> = { shop: 'The shop', customer: 'The customer' };

function Both({ ticket, actions }: { ticket: TicketView; actions: TicketActions }) {
  // Only used below 1024 pixels, where one side shows at a time. The customer acts first.
  const [shown, setShown] = useState<Side>('customer');
  return (
    <div className="both" data-shown={shown}>
      <h1 className="unseen">Both sides of one ticket</h1>
      <div className="both__switch" role="group" aria-label="Which side to show">
        {(['shop', 'customer'] as const).map((side) => (
          <button key={side} aria-pressed={shown === side} onClick={() => setShown(side)}>
            {NAMES[side]}
          </button>
        ))}
      </div>
      {actions.refusal && (
        <p className="alert" role="alert">
          {actions.refusal}
        </p>
      )}
      <div className="both__sides">
        <div className="both__board" data-side="shop">
          <p className="tag both__name">{NAMES.shop}</p>
          <ShopSide ticket={ticket} actions={actions} beside />
        </div>
        <div className="both__board" data-side="customer">
          <p className="tag both__name">{NAMES.customer}</p>
          <CustomerSide ticket={ticket} actions={actions} beside />
        </div>
      </div>
      {(ticket.status === 'closed' || ticket.status === 'expired') && (
        <p className="both__again">
          <Link to={ROUTES.bothStart}>Start again with a new ticket</Link>
        </p>
      )}
      <FiberDetails ticket={ticket} />
    </div>
  );
}
