import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useCreateTicket, useShop } from '../client/hooks.tsx';
import { NOTICES } from '../client/notices.ts';
import { previewReturns } from '../client/preview.ts';
import { ROUTES, pathTo } from '../client/routes.ts';
import { FEE_STEP_NAIRA, MAX_FEE_NAIRA, formatNaira } from '../core/money.ts';
import { STUBS_PER_TICKET } from '../core/types.ts';
import type { Interval, Schedule } from '../core/types.ts';
import { Choices } from './choices.tsx';
import { LoadingSheet, ProblemSheet } from './messages.tsx';
import { usePageTitle } from './title.ts';
import './ruled.css';
import './new-ticket.css';

const CLOCKS: Record<Schedule['kind'], string> = { real: 'A real time', demo: 'The demo clock' };
const INTERVALS: Record<Interval, string> = { hour: 'Every hour', half_day: 'Every half day', day: 'Every day' };

/** /shop/new: the shop writes a ticket and sees what goes back when. */
export function NewTicketPage() {
  usePageTitle('New ticket');
  const look = useShop();
  if (look.state === 'loading') return <LoadingSheet words="Opening your shop" />;
  if (look.state === 'problem') return <ProblemSheet text={look.text} />;
  if (look.state === 'none') {
    return (
      <section className="paper sheet message">
        <h1>Open your shop first</h1>
        <p className="lead">A ticket carries your shop's name, so your customer knows whose promise it is.</p>
        <Link className="button" to={ROUTES.shop}>
          Open your shop
        </Link>
      </section>
    );
  }
  return <TicketForm />;
}

function TicketForm() {
  const navigate = useNavigate();
  const { create, creating, refusal } = useCreateTicket();
  const [job, setJob] = useState('');
  const [customer, setCustomer] = useState('');
  const [feeNaira, setFeeNaira] = useState(5000);
  const [clock, setClock] = useState<Schedule['kind']>('real');
  const [readyBy, setReadyBy] = useState(tomorrowAtFour);
  const [interval, setInterval] = useState<Interval>('hour');

  const readyByMs = new Date(readyBy).getTime();
  const schedule: Schedule = clock === 'demo' ? { kind: 'demo' } : { kind: 'real', readyByMs, interval };
  const knowsWhen = clock === 'demo' || !Number.isNaN(readyByMs);

  const submit = async (): Promise<void> => {
    const ticket = await create({ job, customerName: customer.trim() || null, feeNaira, schedule });
    if (ticket) await navigate(pathTo.shopTicket(ticket.id));
  };

  return (
    <div className="paper sheet">
      <form
        className="columns"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="columns__lead">
          <h1>New ticket</h1>
          <p>The express fee splits into five equal stubs. Your customer locks them all before you start.</p>
        </div>

        <div className="ruled">
          <section className="ruled__part">
            <div className="ruled__bar">
              <span className="ruled__number">1</span>
              <h2>The job</h2>
            </div>
            <div className="ruled__body new-ticket__fields">
              <div className="field">
                <label htmlFor="job">What is it?</label>
                <input id="job" required maxLength={80} value={job} onChange={(event) => setJob(event.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="customer">Customer's name, if you want it on the ticket</label>
                <input id="customer" maxLength={40} value={customer} onChange={(event) => setCustomer(event.target.value)} />
              </div>
            </div>
          </section>

          <section className="ruled__part">
            <div className="ruled__bar">
              <span className="ruled__number">2</span>
              <h2>The express fee</h2>
            </div>
            <div className="ruled__body field">
              <label htmlFor="fee">On top of your normal price</label>
              <output className="field__value" htmlFor="fee">
                {formatNaira(feeNaira)}
              </output>
              <input
                id="fee"
                type="range"
                min={FEE_STEP_NAIRA}
                max={MAX_FEE_NAIRA}
                step={FEE_STEP_NAIRA}
                value={feeNaira}
                aria-valuetext={formatNaira(feeNaira)}
                onChange={(event) => setFeeNaira(Number(event.target.value))}
              />
              <p>Five stubs of {formatNaira(feeNaira / STUBS_PER_TICKET)} each.</p>
            </div>
          </section>

          <section className="ruled__part">
            <div className="ruled__bar">
              <span className="ruled__number">3</span>
              <h2>The deadline</h2>
            </div>
            <div className="ruled__body new-ticket__fields">
              <Choices legend="Run the ticket on" name="clock" options={CLOCKS} value={clock} onPick={setClock} />
              {clock === 'demo' ? (
                <p>{NOTICES.demoClock}</p>
              ) : (
                <>
                  <div className="field">
                    <label htmlFor="ready-by">Ready by</label>
                    <input
                      id="ready-by"
                      type="datetime-local"
                      required
                      value={readyBy}
                      onChange={(event) => setReadyBy(event.target.value)}
                    />
                  </div>
                  <Choices
                    legend="If late, one more stub goes back"
                    name="interval"
                    options={INTERVALS}
                    value={interval}
                    onPick={setInterval}
                  />
                </>
              )}
            </div>
          </section>
        </div>

        <section className="columns__notes new-ticket__preview">
          <h2>If you are late</h2>
          {knowsWhen ? (
            <ol className="dotted">
              {previewReturns({ feeNaira, schedule }).map((step) => (
                <li key={step.stub}>
                  <span className="new-ticket__when">{step.when}</span>
                  <span>
                    <strong>{formatNaira(step.returnedNaira)}</strong> back, you keep {formatNaira(step.shopKeepsNaira)}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p>Pick a ready-by time to see what goes back when.</p>
          )}
          <p>Ready before the first of these? You keep all {formatNaira(feeNaira)}.</p>
          {refusal && (
            <p className="alert" role="alert">
              {refusal}
            </p>
          )}
          <button className="button" disabled={creating}>
            Make the ticket
          </button>
        </section>
      </form>
    </div>
  );
}

/** Tomorrow at 4 pm in the form a date field wants, on this device's own clock. */
function tomorrowAtFour(): string {
  const day = new Date();
  day.setDate(day.getDate() + 1);
  const two = (value: number): string => String(value).padStart(2, '0');
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}T16:00`;
}
