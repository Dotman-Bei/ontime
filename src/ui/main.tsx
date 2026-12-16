import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { NAME, NOTICES, TAGLINE } from '../client/notices.ts';

// A bare page for the first deploy. Step 1.5 replaces this file with the real pages.
const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <p data-testid="mode-notice">{NOTICES.simulated}</p>
      <h1>{NAME}</h1>
      <p>{TAGLINE}</p>
    </StrictMode>,
  );
}
