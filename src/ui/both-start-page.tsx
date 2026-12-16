import { useNavigate } from 'react-router';
import type { DemoStep } from '../client/demo.ts';
import { useStartDemo } from '../client/hooks.tsx';
import { pathTo } from '../client/routes.ts';
import { sampleTicket } from './sample.ts';
import { Ticket } from './ticket.tsx';
import { usePageTitle } from './title.ts';
import './hero.css';

const STEP_WORDS: Record<DemoStep, string> = {
  signing_up: 'Signing up the shop.',
  opening_channel:
    'Opening the shop’s payment channel. This step happens on the chain, once, and can take a few minutes with real payments.',
  writing_ticket: 'Writing the ticket.',
};

/** /both: one tap makes a demo ticket and opens both sides of it. */
export function BothStartPage() {
  usePageTitle('Both sides');
  const navigate = useNavigate();
  const { start, step, refusal } = useStartDemo();
  const begin = async (): Promise<void> => {
    const id = await start();
    if (id) await navigate(pathTo.both(id));
  };
  return (
    <div className="paper sheet">
      <div className="hero">
        <h1>Play the shop and the customer</h1>
        <div className="hero__text">
          <p className="lead">
            Lock the fee as the customer, then be late as the shop. The demo clock is fast, so the whole story takes about
            two minutes.
          </p>
          <button className="button" data-testid="start-demo" disabled={step !== null} onClick={() => void begin()}>
            Make this ticket
          </button>
          <p role="status" className="hero__news">
            {step && STEP_WORDS[step]}
          </p>
          {refusal && (
            <p className="alert" role="alert">
              {refusal}
            </p>
          )}
        </div>
      </div>
      <div className="hero__ticket">
        <Ticket ticket={sampleTicket()} side="customer" example />
      </div>
    </div>
  );
}
