import { Link } from 'react-router';
import { TAGLINE } from '../client/notices.ts';
import { ROUTES } from '../client/routes.ts';
import type { StubStatus } from '../core/types.ts';
import { sampleTicket } from './sample.ts';
import { Ticket } from './ticket.tsx';
import { usePageTitle } from './title.ts';
import './hero.css';
import './ruled.css';
import './home.css';

const ON_TIME: StubStatus[] = ['paid', 'paid', 'paid', 'paid', 'paid'];
const LATE: StubStatus[] = ['returned', 'returned', 'paid', 'paid', 'paid'];

const STEPS = [
  {
    title: 'The shop writes the ticket',
    text: 'One job, one ready-by time, one express fee on top of the normal price. The customer gets a link.',
  },
  {
    title: 'The customer locks the fee',
    text: 'It locks as five stubs. While they are locked, neither the shop nor the customer can spend them.',
  },
  {
    title: 'The clock decides',
    text: 'Late? One stub goes back straight away, and one more for every hour after. The rest is paid when the job is collected.',
  },
] as const;

/** /: the promise, the ticket itself, and how one job ends on time or late. */
export function HomePage() {
  usePageTitle('Express jobs with a promise');
  const schedule = { kind: 'real', readyByMs: nextFridayAtFour(), interval: 'hour' } as const;
  const example = { schedule, readyByMs: schedule.readyByMs };
  return (
    <div className="paper sheet home">
      <div className="hero">
        <h1>{TAGLINE}</h1>
        <div className="hero__text">
          <p className="lead">
            For tailors and laundries that sell express jobs. Your customer locks the express fee first, and part of it goes
            back to them for every hour you are late.
          </p>
          <p className="home__ways">
            <Link className="button" to={ROUTES.bothStart}>
              Try both sides
            </Link>
            <Link className="button button--line" to={ROUTES.shop}>
              Open your shop
            </Link>
          </p>
        </div>
      </div>
      <div className="hero__ticket">
        <Ticket ticket={sampleTicket(undefined, example)} side="customer" example />
      </div>

      <section className="home__ends" aria-labelledby="ends">
        <h2 id="ends">One job, two endings</h2>
        <div className="home__boards">
          <div>
            <h3>Ready at 3:30 pm</h3>
            <p>On time. The shop gets all ₦5,000 when the customer collects.</p>
            <Ticket ticket={sampleTicket(ON_TIME, example)} side="customer" example />
          </div>
          <div>
            <h3>Ready at 5:30 pm</h3>
            <p>Late. ₦1,000 went back at 4 pm and ₦1,000 at 5 pm. The shop gets ₦3,000.</p>
            <Ticket ticket={sampleTicket(LATE, example)} side="customer" example />
          </div>
        </div>
      </section>

      <section aria-labelledby="steps">
        <h2 id="steps">How a ticket works</h2>
        <ol className="ruled home__steps">
          {STEPS.map(({ title, text }, index) => (
            <li key={title}>
              <div className="ruled__bar">
                <span className="ruled__number">{index + 1}</span>
                <h3>{title}</h3>
              </div>
              <p className="ruled__body">{text}</p>
            </li>
          ))}
        </ol>
        <p className="home__more">
          <Link to={ROUTES.howItWorks}>See who holds the money, and what this can't do yet</Link>
        </p>
      </section>
    </div>
  );
}

function nextFridayAtFour(): number {
  const day = new Date();
  day.setDate(day.getDate() + ((5 - day.getDay() + 7) % 7 || 7));
  return day.setHours(16, 0, 0, 0);
}
