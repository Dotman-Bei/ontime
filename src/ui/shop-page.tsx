import { useState } from 'react';
import { Link } from 'react-router';
import { useShop } from '../client/hooks.tsx';
import { ROUTES, pathTo } from '../client/routes.ts';
import { STUB_WORDS, TICKET_WORDS, formatMoment } from '../client/words.ts';
import { REFUSALS } from '../core/errors.ts';
import { formatNaira } from '../core/money.ts';
import type { Trade } from '../core/types.ts';
import type { ShopView, TicketView } from '../core/views.ts';
import { Choices } from './choices.tsx';
import { StubIcon } from './icons.tsx';
import { LoadingSheet, ProblemSheet } from './messages.tsx';
import { usePageTitle } from './title.ts';
import './hero.css';
import './side.css';
import './shop-page.css';

/** /shop: sign-up for a new shop, and its job book after that. */
export function ShopPage() {
  usePageTitle('My shop');
  const look = useShop();
  if (look.state === 'loading') return <LoadingSheet words="Opening your shop" />;
  if (look.state === 'problem') return <ProblemSheet text={look.text} />;
  if (look.state === 'none') return <SignUp {...look} />;
  return <JobBook shop={look.shop} />;
}

const TRADES: Record<Trade, string> = { laundry: 'Laundry', tailor: 'Tailor', other: 'Other' };

function SignUp({ signUp, signingUp, refusal }: Pick<ReturnType<typeof useShop>, 'signUp' | 'signingUp' | 'refusal'>) {
  const [name, setName] = useState('');
  const [trade, setTrade] = useState<Trade>('laundry');
  return (
    <div className="paper sheet">
      <div className="hero">
        <div>
          <h1>Sell express jobs your customers believe in</h1>
          <p className="lead sign-up__promise">
            Your customer locks the express fee before you start. Finish on time and all of it is yours. If you are late,
            part of it goes back to them by itself.
          </p>
        </div>
        <form
          className="card sign-up__form"
          onSubmit={(event) => {
            event.preventDefault();
            signUp({ name, trade });
          }}
        >
          <h2>Open your shop</h2>
          <div className="field">
            <label htmlFor="shop-name">Shop name</label>
            <input
              id="shop-name"
              required
              maxLength={60}
              autoComplete="organization"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <Choices legend="What you do" name="trade" options={TRADES} value={trade} onPick={setTrade} />
          {refusal && (
            <p className="alert" role="alert">
              {refusal}
            </p>
          )}
          <button className="button" disabled={signingUp}>
            Open the shop
          </button>
          <p className="small">No password. This browser remembers your shop.</p>
        </form>
      </div>
    </div>
  );
}

function JobBook({ shop }: { shop: ShopView }) {
  const [pointedAt, setPointedAt] = useState<string | null>(null);
  const newestFirst = [...shop.tickets].sort((a, b) => b.createdAtMs - a.createdAtMs);
  const preview = newestFirst.find(({ id }) => id === pointedAt) ?? newestFirst[0];
  return (
    <div className="paper sheet">
      <div className="job-book">
        <div className="job-book__head">
          <h1>{shop.name}</h1>
          <Link className="button" to={ROUTES.newTicket}>
            New ticket
          </Link>
        </div>
        <ChannelNews channel={shop.channel} />
        <div className="job-book__panel" data-empty={newestFirst.length === 0 || undefined}>
          <ShopRecordCard shop={shop} />
          {newestFirst.length === 0 ? (
            <div className="job-book__empty">
              <h2>No tickets yet</h2>
              <p>
                A ticket holds one express job: what it is, when it will be ready, and the fee your customer locks before you
                start.
              </p>
              <p>
                <Link to={ROUTES.newTicket}>Write your first ticket</Link>
              </p>
            </div>
          ) : (
            <section className="job-book__tickets">
              <h2>Tickets</h2>
              <ul>
                {newestFirst.map((ticket) => (
                  <li key={ticket.id} onMouseEnter={() => setPointedAt(ticket.id)} onFocus={() => setPointedAt(ticket.id)}>
                    <TicketRow ticket={ticket} picked={ticket === preview} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {preview && <StubsCard ticket={preview} />}
        </div>
      </div>
    </div>
  );
}

/** Money can only be locked once the channel is open, so say where that stands. */
function ChannelNews({ channel }: Pick<ShopView, 'channel'>) {
  const words: Record<ShopView['channel'], string | null> = {
    ready: null,
    none: 'Your payment channel is about to open.',
    opening:
      'Your payment channel is opening. This is a step on the chain: it can take a few minutes, and it happens once. You can write tickets now, and your customers can lock their fees when it is done.',
    failed: "Your payment channel didn't open. OnTime keeps trying by itself.",
    unreachable: REFUSALS.network_unreachable,
  };
  const news = words[channel];
  return news ? (
    <p className="alert" role="status">
      {news}
    </p>
  ) : null;
}

function ShopRecordCard({ shop: { record, earnedNaira } }: { shop: ShopView }) {
  return (
    <section className="job-book__record">
      <h2>Your record</h2>
      {record.finished === 0 ? (
        <p>Your record starts with your first finished ticket.</p>
      ) : (
        <dl>
          <div>
            <dt>On time</dt>
            <dd>
              {record.onTime} of {record.finished}
            </dd>
          </div>
          <div>
            <dt>Late</dt>
            <dd>{record.late}</dd>
          </div>
          <div>
            <dt>Stubs returned</dt>
            <dd>{record.stubsReturned}</dd>
          </div>
        </dl>
      )}
      <dl>
        <div>
          <dt>Paid to you</dt>
          <dd data-testid="shop-earned">{formatNaira(earnedNaira)}</dd>
        </div>
      </dl>
    </section>
  );
}

function TicketRow({ ticket, picked }: { ticket: TicketView; picked: boolean }) {
  return (
    <Link className="row" to={pathTo.shopTicket(ticket.id)} data-picked={picked || undefined}>
      <span className="row__job">{ticket.job}</span>
      <span className="row__fee">{formatNaira(ticket.feeNaira)}</span>
      <span className="row__state">{TICKET_WORDS[ticket.status]}</span>
      <span className="row__when">
        {ticket.readyByMs === null ? 'Demo clock' : `Ready by ${formatMoment(ticket.readyByMs)}`}
      </span>
      <span className="row__stubs" aria-hidden="true">
        {ticket.stubs.map((stub) => (
          <i key={stub.number} data-status={stub.status} />
        ))}
      </span>
      <span className="row__money">
        {formatNaira(ticket.returnedNaira)} returned, {formatNaira(ticket.paidNaira)} paid
      </span>
    </Link>
  );
}

/** The stubs of the ticket under the pointer. An extra for wide screens: the rows already say it all. */
function StubsCard({ ticket }: { ticket: TicketView }) {
  return (
    <div className="card job-book__card" aria-hidden="true">
      <h3>{ticket.job}</h3>
      <ul>
        {ticket.stubs.map((stub) => (
          <li key={stub.number}>
            <StubIcon status={stub.status} />
            <span>{STUB_WORDS.shop[stub.status]}</span>
            <strong>{formatNaira(stub.amountNaira)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
