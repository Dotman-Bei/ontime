import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { useMode } from '../client/hooks.tsx';
import { NAME, NOTICES, TAGLINE, modeNotice } from '../client/notices.ts';
import { ROUTES } from '../client/routes.ts';

/** The binder around every page: menu strip, payment notice, the page, and a foot strip. */
export function Frame({ children }: { children: ReactNode }) {
  const mode = useMode();
  const main = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const opened = useRef(pathname);

  // A new page starts at its top, and a keyboard or screen reader starts there too.
  useEffect(() => {
    if (opened.current === pathname) return;
    opened.current = pathname;
    document.documentElement.scrollTop = 0;
    main.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <div className="binder">
      <a className="button skip" href="#page">
        Skip to the page
      </a>
      <header className="paper strip">
        <Link className="strip__name" to={ROUTES.home}>
          {NAME}
        </Link>
        <p className="strip__tagline">{TAGLINE}</p>
        <nav aria-label="Main">
          <ul>
            <li>
              <NavLink to={ROUTES.shop}>My shop</NavLink>
            </li>
            <li>
              <NavLink to={ROUTES.bothStart}>Both sides</NavLink>
            </li>
          </ul>
        </nav>
      </header>
      <div className="paper strip strip--notice">
        <p>
          <span data-testid="mode-notice">{modeNotice(mode)}</span>
          {mode?.keepsData === false && <> {NOTICES.storageBlocked}</>}
        </p>
      </div>
      <main id="page" ref={main} tabIndex={-1}>
        {children}
      </main>
      <footer className="paper strip strip--foot">
        <p>{NOTICES.exampleRate}</p>
        <Link to={ROUTES.howItWorks}>How it works</Link>
      </footer>
    </div>
  );
}
