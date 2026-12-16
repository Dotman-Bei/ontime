// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MESSAGES, NOTICES } from '../client/notices.ts';
import { ErrorNet } from './messages.tsx';
import { SLOW, createBrowser } from './testing.tsx';

it('every page says what kind of payments these are, and what a naira is worth here', async () => {
  createBrowser().open('/no/such/page');
  expect(screen.getByTestId('mode-notice').textContent).toBe(NOTICES.simulated);
  expect(screen.getByText(NOTICES.exampleRate)).toBeTruthy();
  expect(screen.queryByText(new RegExp(NOTICES.storageBlocked))).toBeNull();
});

it('warns when this browser keeps nothing', async () => {
  createBrowser({ keepsData: false }).open('/no/such/page');
  expect(await screen.findByText(new RegExp(NOTICES.storageBlocked), {}, SLOW)).toBeTruthy();
});

it('an unknown address gives a way home', () => {
  createBrowser().open('/no/such/page');
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(MESSAGES.pageNotFound.title);
  expect(screen.getByRole('link', { name: 'Go to the home page' }).getAttribute('href')).toBe('/');
  expect(document.title).toBe("This page doesn't exist | OnTime");
});

it('moves a keyboard to the new page when a link is followed', () => {
  createBrowser().open('/no/such/page');
  fireEvent.click(screen.getByRole('link', { name: 'How it works' }));
  expect(document.activeElement).toBe(screen.getByRole('main'));
});

it('a crash becomes plain words, never a blank page', () => {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const Broken = (): never => {
    throw new Error('secret details');
  };
  render(
    <ErrorNet>
      <Broken />
    </ErrorNet>,
  );
  const message = screen.getByTestId('unexpected-error');
  expect(message.textContent).toContain(MESSAGES.unexpected.title);
  expect(message.textContent).not.toContain('secret details');
  quiet.mockRestore();
});
