import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { createOnTimeApi } from '../client/api.ts';
import { OnTimeProvider } from '../client/hooks.tsx';
import { ErrorNet } from './messages.tsx';
import { Pages } from './pages.tsx';
import './theme.css';
import './frame.css';
import './drawing.css';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <ErrorNet>
        <OnTimeProvider api={createOnTimeApi()}>
          <BrowserRouter>
            <Pages />
          </BrowserRouter>
        </OnTimeProvider>
      </ErrorNet>
    </StrictMode>,
  );
}
