import { Link, useParams } from 'react-router';
import { ROUTES } from '../client/routes.ts';
import { FiberDetails } from './fiber-details.tsx';
import { ShopSide } from './shop-side.tsx';
import { TicketGate } from './ticket-gate.tsx';
import { usePageTitle } from './title.ts';

/** /shop/t/:ticketId, the shop's view of one ticket. */
export function ShopTicketPage() {
  const { ticketId = '' } = useParams();
  usePageTitle("Your customer's ticket");
  return (
    <TicketGate id={ticketId}>
      {(ticket, actions) => (
        <>
          {ticket.viewer.isShop && (
            <p className="back">
              <Link to={ROUTES.shop}>All your tickets</Link>
            </p>
          )}
          <ShopSide ticket={ticket} actions={actions} />
          <FiberDetails ticket={ticket} />
        </>
      )}
    </TicketGate>
  );
}
