import { Component } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { MESSAGES } from '../client/notices.ts';
import type { Message } from '../client/notices.ts';
import { usePageTitle } from './title.ts';

/** One short sheet that says what happened and gives one way on. */
export function MessageSheet({ message, testId }: { message: Message; testId?: string }) {
  usePageTitle(message.title);
  return (
    <section className="paper sheet message" data-testid={testId}>
      <h1>{message.title}</h1>
      <p className="lead">{message.text}</p>
      <Link className="button" to={message.action.to}>
        {message.action.label}
      </Link>
    </section>
  );
}

/** Holds the page's place while something loads, so nothing jumps. */
export function LoadingSheet({ words }: { words: string }) {
  return (
    <section className="paper sheet" role="status">
      <p className="lead">{words}</p>
    </section>
  );
}

/** Nothing could be loaded. The page keeps asking by itself. */
export function ProblemSheet({ text }: { text: string }) {
  return (
    <section className="paper sheet message" role="alert">
      <h1>We can't show this right now</h1>
      <p className="lead">{text}</p>
      <p>This page keeps trying by itself.</p>
    </section>
  );
}

/** The last net: a crash in any page becomes plain words and a way home, never a blank page. */
export class ErrorNet extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };

  static getDerivedStateFromError(): { broken: boolean } {
    return { broken: true };
  }

  override render(): ReactNode {
    if (!this.state.broken) return this.props.children;
    const { title, text, action } = MESSAGES.unexpected;
    return (
      <div className="binder">
        <main>
          <section className="paper sheet message" data-testid="unexpected-error" role="alert">
            <h1>{title}</h1>
            <p className="lead">{text}</p>
            {/* A full load, so the page starts clean. */}
            <a className="button" href={action.to}>
              {action.label}
            </a>
          </section>
        </main>
      </div>
    );
  }
}
