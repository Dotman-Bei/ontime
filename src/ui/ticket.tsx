import { useEffect, useRef, useState } from 'react';
import { useTimeLeft } from '../client/hooks.tsx';
import { NOTICES } from '../client/notices.ts';
import { previewReturns } from '../client/preview.ts';
import { STUB_WORDS, TICKET_WORDS, formatMoment, formatTimeLeft, intervalWords } from '../client/words.ts';
import { formatNaira } from '../core/money.ts';
import type { StubStatus } from '../core/types.ts';
import type { TicketView } from '../core/views.ts';
import { StubIcon } from './icons.tsx';
import './ticket.css';

export type Side = 'customer' | 'shop';

interface TicketProps {
  ticket: TicketView;
  side: Side;
  /** True for the one ticket on a page that carries the test names. False for a second copy of it. */
  main?: boolean;
  /** An example has no clock. */
  example?: boolean;
}

/** The job ticket with its five stubs. Every page shows this same object. */
export function Ticket({ ticket, side, main = true, example = false }: TicketProps) {
  const demo = ticket.schedule.kind === 'demo';
  return (
    <article className="ticket" aria-label={`Ticket from ${ticket.shop.name}`}>
      <div className="ticket__label">
        <div className="ticket__head">
          <p className="ticket__shop">{ticket.shop.name}</p>
          {demo && (
            <p className="ticket__demo" data-testid={main && !example ? 'demo-notice' : undefined}>
              {NOTICES.demoClock}
            </p>
          )}
        </div>
        <dl className="ticket__boxes">
          <div className="ticket__box ticket__box--wide">
            <dt>Job</dt>
            <dd>{ticket.job}</dd>
          </div>
          {ticket.customerName && (
            <div className="ticket__box ticket__box--wide">
              <dt>For</dt>
              <dd>{ticket.customerName}</dd>
            </div>
          )}
          <div className="ticket__box">
            <dt>Ready by</dt>
            <dd>{readyBy(ticket)}</dd>
          </div>
          <div className="ticket__box ticket__box--fee">
            <dt>Express fee</dt>
            <dd>{formatNaira(ticket.feeNaira)}</dd>
          </div>
          <div className="ticket__box ticket__box--late">
            <dt>Late</dt>
            <dd>
              {formatNaira(ticket.stubNaira)} back, then every {intervalWords(ticket)}
            </dd>
          </div>
        </dl>
      </div>
      {!example && <Clock ticket={ticket} side={side} />}
      <ol className="stubs" aria-label="The express fee, in five stubs">
        {ticket.stubs.map((stub) => (
          <li
            key={stub.number}
            className="stub"
            data-status={stub.status}
            data-testid={main && !example ? `stub-${stub.number}` : undefined}
          >
            <span className="stub__number">
              <span className="unseen">Stub </span>
              {stub.number}
            </span>
            <StubIcon status={stub.status} />
            <span className="stub__amount">{formatNaira(stub.amountNaira)}</span>
            <span className="stub__words">{STUB_WORDS[side][stub.status]}</span>
          </li>
        ))}
      </ol>
      {!example && <StubNews ticket={ticket} side={side} />}
    </article>
  );
}

/** A demo ticket has no ready-by time until its fee is locked, so it says when that will be. */
const readyBy = (ticket: TicketView): string =>
  ticket.readyByMs === null ? (previewReturns(ticket)[0]?.when ?? '') : formatMoment(ticket.readyByMs);

/** Where the ticket stands, and the time to whatever happens next by itself. */
function Clock({ ticket, side }: { ticket: TicketView; side: Side }) {
  const next = nextEvent(ticket, side);
  const left = useTimeLeft(next?.atMs ?? null, ticket);
  return (
    <div className="clock" data-late={isLate(ticket) || undefined}>
      <p className="clock__status">{TICKET_WORDS[ticket.status]}</p>
      {next && left !== null && (
        <p className="clock__next">
          <span>{next.words}</span> <strong>{formatTimeLeft(left)}</strong>
        </p>
      )}
      {ticket.status === 'locking' && (
        <p className="clock__next">
          <strong>{ticket.stubsLocked} of 5</strong> <span>locked</span>
        </p>
      )}
    </div>
  );
}

/** The ready-by time has passed and the shop hasn't said "Ready". */
export const isLate = (ticket: TicketView): boolean =>
  ticket.status === 'running' && ticket.readyByMs !== null && ticket.nowMs >= ticket.readyByMs;

function nextEvent(ticket: TicketView, side: Side): { atMs: number; words: string } | null {
  if (ticket.status === 'ready' && ticket.waitingEndsAtMs !== null) {
    const words = side === 'customer' ? 'If nobody answers, the shop is paid in' : 'If nobody answers, you are paid in';
    return { atMs: ticket.waitingEndsAtMs, words };
  }
  if (ticket.nextReturnAtMs === null) return null;
  return { atMs: ticket.nextReturnAtMs, words: isLate(ticket) ? 'Next stub goes back in' : 'Due in' };
}

/** Says each stub's change aloud, once, for people who can't see the tiles. */
function StubNews({ ticket, side }: { ticket: TicketView; side: Side }) {
  const before = useRef<StubStatus[] | null>(null);
  const [news, setNews] = useState('');
  const now = ticket.stubs.map((stub) => stub.status);
  const key = now.join();
  useEffect(() => {
    const known = before.current;
    before.current = now;
    if (!known) return;
    const changed = ticket.stubs.filter((stub, index) => known[index] !== stub.status);
    setNews(changed.map((stub) => `Stub ${stub.number}: ${STUB_WORDS[side][stub.status]}.`).join(' '));
    // The joined statuses say when anything changed.
  }, [key, side]);
  return (
    <p className="unseen ticket__news" role="status">
      {news}
    </p>
  );
}
