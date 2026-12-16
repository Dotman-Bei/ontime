import { Link } from 'react-router';
import { useMode } from '../client/hooks.tsx';
import { LIMITATIONS, NOTICES, TRUST_POINTS } from '../client/notices.ts';
import { ROUTES } from '../client/routes.ts';
import { usePageTitle } from './title.ts';
import './ruled.css';
import './how-it-works.css';

/** /how-it-works: who can do what with the money, what is real, and every limit. */
export function HowItWorksPage() {
  usePageTitle('How it works');
  const mode = useMode();
  return (
    <div className="paper sheet">
      <div className="columns how">
        <div className="columns__lead">
          <h1>How it works</h1>
          <p>The fee is locked on Fiber, the payment network of CKB. Each of the five stubs is its own locked payment.</p>
          <p>
            <Link className="button" to={ROUTES.bothStart}>
              Try both sides
            </Link>
          </p>
        </div>

        <div className="how__lists">
          <section aria-labelledby="trust">
            <h2 id="trust">Who you have to trust</h2>
            <NumberedList points={TRUST_POINTS} />
          </section>
          <section aria-labelledby="limits">
            <h2 id="limits">What it can't do yet</h2>
            <NumberedList points={LIMITATIONS} />
          </section>
        </div>

        <section className="columns__notes" aria-labelledby="real">
          <h2 id="real">Real or simulated</h2>
          <ul className="dotted">
            <li>This copy of OnTime: {mode?.payments === 'live' ? 'real payments, test money.' : 'simulated payments.'}</li>
            {mode?.runsIn === 'browser' && <li>{NOTICES.privateCopy}</li>}
            <li>The rules for what goes back and when are the same code in both.</li>
            <li>With real payments, a ticket's stubs lock, go back and get paid over Fiber on the CKB test network.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}

function NumberedList({ points }: { points: readonly string[] }) {
  return (
    <ol className="ruled">
      {points.map((point, index) => (
        <li key={point} className="ruled__bar how__point">
          <span className="ruled__number">{index + 1}</span>
          <p>{point}</p>
        </li>
      ))}
    </ol>
  );
}
