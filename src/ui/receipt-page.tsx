import { Link, useParams } from 'react-router';
import { pathTo } from '../client/routes.ts';
import { STUB_WORDS, TICKET_WORDS, formatMoment, stubReason } from '../client/words.ts';
import { formatNaira } from '../core/money.ts';
import type { TicketView } from '../core/views.ts';
import { StubIcon } from './icons.tsx';
import { TicketGate } from './ticket-gate.tsx';
import { usePageTitle } from './title.ts';
import './ruled.css';
import './receipt.css';

/** /t/:ticketId/receipt: where every stub went, when and why. */
export function ReceiptPage() {
  const { ticketId = '' } = useParams();
  usePageTitle('Receipt');
  return <TicketGate id={ticketId}>{(ticket) => <Receipt ticket={ticket} />}</TicketGate>;
}

function Receipt({ ticket }: { ticket: TicketView }) {
  // Someone who plays both sides in one browser reads the customer's words.
  const side = ticket.viewer.isShop && !ticket.viewer.isCustomer ? 'shop' : 'customer';
  return (
    <div className="receipt">
      <div className="receipt__head">
        <h1>Receipt</h1>
        <p className="lead">{outcomeWords(ticket)}</p>
      </div>
      <dl className="receipt__label">
        <div>
          <dt>Shop</dt>
          <dd>{ticket.shop.name}</dd>
        </div>
        <div>
          <dt>Job</dt>
          <dd>{ticket.job}</dd>
        </div>
        {ticket.readyByMs !== null && (
          <div>
            <dt>Ready by</dt>
            <dd>{exactMoment(ticket, ticket.readyByMs)}</dd>
          </div>
        )}
      </dl>
      <ol className="ruled receipt__stubs" aria-label="Where each stub went">
        {ticket.stubs.map((stub) => (
          <li key={stub.number} className="receipt__stub" data-testid={`stub-${stub.number}`} data-status={stub.status}>
            <span className="ruled__number">{stub.number}</span>
            <StubIcon status={stub.status} />
            <span className="receipt__words">
              <strong>{STUB_WORDS[side][stub.status]}</strong>
              {stub.reason && <span>{stubReason(stub)}</span>}
            </span>
            {stub.finishedAtMs !== null && (
              <time className="receipt__time" dateTime={new Date(stub.finishedAtMs).toISOString()}>
                {exactMoment(ticket, stub.finishedAtMs)}
              </time>
            )}
            <span className="receipt__amount">{formatNaira(stub.amountNaira)}</span>
          </li>
        ))}
      </ol>
      <dl className="receipt__totals">
        <div>
          <dt>Returned to the customer</dt>
          <dd>{formatNaira(ticket.returnedNaira)}</dd>
        </div>
        <div>
          <dt>Paid to the shop</dt>
          <dd>{formatNaira(ticket.paidNaira)}</dd>
        </div>
        <div>
          <dt>Express fee</dt>
          <dd>{formatNaira(ticket.feeNaira)}</dd>
        </div>
      </dl>
      <p>
        <Link
          className="button button--line"
          to={side === 'shop' ? pathTo.shopTicket(ticket.id) : pathTo.customerTicket(ticket.id)}
        >
          Back to the ticket
        </Link>
      </p>
    </div>
  );
}

function outcomeWords(ticket: TicketView): string {
  if (ticket.outcome === 'on_time') return 'The job was on time.';
  if (ticket.outcome === 'late') return 'The job was late.';
  return `This receipt isn't final yet. The ticket says: ${TICKET_WORDS[ticket.status].toLowerCase()}.`;
}

/** A demo ticket's stubs end seconds apart, so its receipt shows seconds. */
const exactMoment = (ticket: TicketView, ms: number): string =>
  ticket.schedule.kind === 'real'
    ? formatMoment(ms)
    : new Date(ms).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
