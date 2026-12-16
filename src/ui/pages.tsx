import { Route, Routes } from 'react-router';
import { MESSAGES } from '../client/notices.ts';
import { Frame } from './frame.tsx';
import { MessageSheet } from './messages.tsx';

/** Every page, inside the binder. */
export function Pages() {
  return (
    <Frame>
      <Routes>
        <Route path="*" element={<MessageSheet message={MESSAGES.pageNotFound} />} />
      </Routes>
    </Frame>
  );
}
