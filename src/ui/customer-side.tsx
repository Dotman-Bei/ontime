import { Link } from 'react-router';
import { usePurse } from '../client/hooks.tsx';
import type { TicketActions } from '../client/hooks.tsx';
import { pathTo } from '../client/routes.ts';
import { promise } from '../client/words.ts';
import { formatNaira } from '../core/money.ts';
import type { TicketView } from '../core/views.ts';
import { Ticket, isLate } from './ticket.tsx';
import './side.css';

interface CustomerSideProps {
  ticket: TicketView;
  actions: TicketActions;
  /** True on the both-sides page, which has its own main heading and shows refusals itself. */
  beside?: boolean;
}

/** Everything the customer sees and does with one ticket. */
export function CustomerSide({ ticket, actions, beside = false }: CustomerSideProps) {
  const { title, text } = customerWords(ticket);
  const Heading = beside ? 'h2' : 'h1';
  return (
    <section className="side" aria-label="The customer's side">
      <div className="side__head">
        <Heading>{title}</Heading>
        <p>{text}</p>
      </div>
      <div className="side__ticket">
        <Ticket ticket={ticket} side="customer" />
      </div>
      <CustomerActions ticket={ticket} actions={actions} beside={beside} />
      <div className="side__money card">
        <Purse />
        {ticket.can.collected && (
          <p className="small side__note">Tap “Collected” only with the job in your hands. It pays the shop.</p>
        )}
        <p className="small side__note">{recordWords(ticket.shop)}</p>
      </div>
    </section>
  );
}

function CustomerActions({ ticket, actions, beside }: Required<CustomerSideProps>) {
  const { can, status, viewer } = ticket;
  const over = status === 'closing' || status === 'closed';
  if (viewer.lockedElsewhere) {
    return (
      <p className="side__actions">
        The fee was locked in another browser. Only that browser can confirm collection, so you can look at this ticket
        here but not change it.
      </p>
    );
  }
  if (!can.lock && !can.collected && !can.notReady && !over) return null;
  return (
    <div className="side__actions">
      {actions.refusal && !beside && (
        <p className="alert" role="alert">
          {actions.refusal}
        </p>
      )}
      {can.lock && (
        <button className="button" data-testid="lock-fee" disabled={actions.busy} onClick={actions.lock}>
          Lock the {formatNaira(ticket.feeNaira)} fee
        </button>
      )}
      {can.collected && (
        <button
          className={status === 'ready' ? 'button' : 'button button--line'}
          data-testid="collected"
          disabled={actions.busy}
          onClick={actions.collected}
        >
          Collected
        </button>
      )}
      {can.notReady && (
        <button className="button button--line" data-testid="not-ready" disabled={actions.busy} onClick={actions.notReady}>
          It isn't ready
        </button>
      )}
      {over && (
        <Link className="button button--line" to={pathTo.receipt(ticket.id)}>
          See the receipt
        </Link>
      )}
    </div>
  );
}

/** The customer's money in one bar: free, locked, and paid out. */
function Purse() {
  const purse = usePurse();
  const parts = [
    { name: 'Available', naira: purse?.availableNaira, testId: 'purse-available' },
    { name: 'Locked', naira: purse?.lockedNaira, testId: 'purse-locked' },
    { name: 'Paid to shops', naira: purse?.paidNaira, testId: 'purse-paid' },
  ];
  return (
    <div className="purse">
      <h3>Your purse</h3>
      <div className="purse__bar" aria-hidden="true">
        {parts.map(({ name, naira = 0, testId }) => (
          <span key={name} data-part={testId} style={{ flexGrow: naira }} />
        ))}
      </div>
      <dl className="purse__parts">
        {parts.map(({ name, naira, testId }) => (
          <div key={name} data-part={testId}>
            <dt>{name}</dt>
            <dd data-testid={testId}>{naira === undefined ? 'Opening' : formatNaira(naira)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function recordWords({ name, record: { finished, onTime, stubsReturned } }: TicketView['shop']): string {
  if (finished === 0) return `${name}'s record starts with its first finished ticket.`;
  const returned = stubsReturned === 1 ? '1 stub' : `${stubsReturned} stubs`;
  return `${name}'s record: ${onTime} of ${finished} on time, ${returned} returned to customers.`;
}

function customerWords(ticket: TicketView): { title: string; text: string } {
  const [returned, paid] = [formatNaira(ticket.returnedNaira), formatNaira(ticket.paidNaira)];
  switch (ticket.status) {
    case 'open':
      if (ticket.failedLocks > 0) {
        return {
          title: 'Nothing was taken',
          text: "The fee didn't lock in full, so every stub came back to you. You can try again.",
        };
      }
      return { title: 'Lock the express fee', text: promise(ticket) };
    case 'locking':
      return { title: 'Locking your fee', text: 'Five stubs lock one by one. None of it has gone to the shop.' };
    case 'unlocking':
      return { title: "The fee didn't lock", text: 'Nothing was taken. Any stub that locked is coming back to you.' };
    case 'running':
      if (isLate(ticket)) {
        return {
          title: 'This job is late',
          text: 'One stub comes back now, and one more each time the clock runs out.',
        };
      }
      return { title: 'Your fee is locked', text: 'The shop gets it when you collect the job. Every late stub comes back.' };
    case 'ready':
      return { title: 'The shop says it is ready', text: "Collect the job and tap “Collected”. If it isn't there, say so." };
    case 'closing':
      return { title: 'Finishing the payments', text: 'Each stub shows where it went as soon as it arrives.' };
    case 'closed':
      if (ticket.paidNaira === 0) {
        return { title: 'The whole fee came back', text: `All ${returned} is in your purse again.` };
      }
      return ticket.returnedNaira === 0
        ? { title: 'The job is finished', text: `All ${paid} was paid to the shop.` }
        : { title: 'The job is finished', text: `${returned} came back to you, and ${paid} was paid to the shop.` };
    case 'expired':
      return { title: 'This ticket has ended', text: 'The fee was never locked. Ask the shop for a new ticket.' };
  }
}
