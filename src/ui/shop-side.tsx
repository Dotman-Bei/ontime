import { useState } from 'react';
import { Link } from 'react-router';
import { useMode, useShop } from '../client/hooks.tsx';
import type { TicketActions } from '../client/hooks.tsx';
import { NOTICES } from '../client/notices.ts';
import { pathTo, ticketLink } from '../client/routes.ts';
import { formatNaira } from '../core/money.ts';
import type { TicketView } from '../core/views.ts';
import { Ticket, isLate } from './ticket.tsx';
import './side.css';
import './shop-side.css';

interface ShopSideProps {
  ticket: TicketView;
  actions: TicketActions;
  /**
   * True on the both-sides page, which has its own main heading and shows refusals itself.
   * The customer is already there, so no link is needed, and their ticket carries the test names.
   */
  beside?: boolean;
}

/** Everything the shop sees and does with one ticket. */
export function ShopSide({ ticket, actions, beside = false }: ShopSideProps) {
  const { title, text } = shopWords(ticket);
  const Heading = beside ? 'h2' : 'h1';
  const over = ticket.status === 'closing' || ticket.status === 'closed';
  return (
    <section className="side" aria-label="The shop's side">
      <div className="side__head">
        <Heading>{title}</Heading>
        <p>{text}</p>
      </div>
      <div className="side__ticket">
        <Ticket ticket={ticket} side="shop" main={!beside} />
      </div>
      {!ticket.viewer.isShop && (
        <p className="side__actions">This ticket belongs to another shop, so you can look at it here but not change it.</p>
      )}
      {(ticket.can.ready || (over && !beside)) && (
        <div className="side__actions">
          {actions.refusal && !beside && (
            <p className="alert" role="alert">
              {actions.refusal}
            </p>
          )}
          {ticket.can.ready && (
            <button className="button" data-testid="ready" disabled={actions.busy} onClick={actions.ready}>
              Ready
            </button>
          )}
          {over && (
            <Link className="button button--line" to={pathTo.receipt(ticket.id)}>
              See the receipt
            </Link>
          )}
        </div>
      )}
      <div className="side__money card">
        {ticket.status === 'open' && !beside && <CustomerLink id={ticket.id} />}
        <Takings ticket={ticket} />
      </div>
    </section>
  );
}

function Takings({ ticket }: { ticket: TicketView }) {
  const look = useShop();
  const earned = look.state === 'shown' ? formatNaira(look.shop.earnedNaira) : 'Loading';
  return (
    <div>
      <h3>Express fees</h3>
      <dl className="takings">
        <div>
          <dt>Paid to you, all tickets</dt>
          <dd data-testid="shop-earned">{earned}</dd>
        </div>
        <div>
          <dt>This ticket, paid to you</dt>
          <dd>{formatNaira(ticket.paidNaira)}</dd>
        </div>
        <div>
          <dt>This ticket, gone back</dt>
          <dd>{formatNaira(ticket.returnedNaira)}</dd>
        </div>
      </dl>
    </div>
  );
}

/** The link the shop sends. The whole address stays visible, so it can be copied by hand too. */
function CustomerLink({ id }: { id: string }) {
  const mode = useMode();
  const [said, setSaid] = useState('');
  const link = ticketLink(id);
  const copy = (): void => {
    const done = (): void => setSaid('Copied. Paste it into a message to your customer.');
    const blocked = (): void => setSaid("This browser didn't allow copying. Select the link and copy it yourself.");
    // Browsers leave the clipboard out on a page that isn't secure.
    const clipboard = navigator.clipboard as Clipboard | undefined;
    if (clipboard) clipboard.writeText(link).then(done, blocked);
    else blocked();
  };
  return (
    <div className="customer-link">
      <h3>
        <label htmlFor="customer-link">Your customer's link</label>
      </h3>
      <input id="customer-link" readOnly value={link} onFocus={(event) => event.target.select()} />
      <button className="button" onClick={copy}>
        Copy link
      </button>
      <p className="small" role="status">
        {said}
      </p>
      {mode?.runsIn === 'browser' && <p className="small">{NOTICES.linkOnlyHere}</p>}
    </div>
  );
}

function shopWords(ticket: TicketView): { title: string; text: string } {
  const [fee, returned, paid] = [ticket.feeNaira, ticket.returnedNaira, ticket.paidNaira].map(formatNaira);
  switch (ticket.status) {
    case 'open':
      return {
        title: 'Send this to your customer',
        text: `The express promise starts when they lock the ${fee} fee.`,
      };
    case 'locking':
      return { title: 'The fee is being locked', text: 'You can start as soon as all five stubs say “Locked for you”.' };
    case 'unlocking':
      return { title: "The fee didn't lock", text: 'Everything is going back to the customer, who can then try again.' };
    case 'running':
      return isLate(ticket)
        ? { title: 'This job is late', text: 'Stubs are going back to the customer. Tap “Ready” to keep the rest.' }
        : { title: 'The fee is locked for you', text: 'Finish in time, tap “Ready”, and no stub goes back.' };
    case 'ready':
      return {
        title: 'Waiting for the customer',
        text: 'You are paid when they tap “Collected”, or when the waiting time runs out.',
      };
    case 'closing':
      return { title: 'Finishing the payments', text: 'Each stub shows where it went as soon as it arrives.' };
    case 'closed':
      if (ticket.paidNaira === 0) {
        return { title: 'The whole fee went back', text: `All ${returned} was returned to the customer.` };
      }
      return ticket.returnedNaira === 0
        ? { title: 'The job is finished', text: `All ${paid} was paid to you.` }
        : { title: 'The job is finished', text: `${paid} was paid to you, and ${returned} went back to the customer.` };
    case 'expired':
      return { title: 'This ticket has ended', text: 'The fee was never locked. Write a new ticket if the job is still on.' };
  }
}
