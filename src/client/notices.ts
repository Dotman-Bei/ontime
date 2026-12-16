import type { ModeView } from '../core/views.ts';

/** Fixed texts. Pages show them word for word (spec 10.5, 10.6 and 13). */
export const NAME = 'OnTime';
export const TAGLINE = 'Ready on time, or the express fee comes back.';

export const NOTICES = {
  simulated: 'Simulated payments. Nothing on this site moves money, real or test.',
  testnet: 'Real Fiber payments on the CKB test network. Test money only.',
  demoClock: 'Demo clock: each late interval is 25 seconds.',
  exampleRate: 'Example rate: ₦500 = 1 test CKB.',
  privateCopy:
    'Every visitor to this site has a private copy. Your tickets stay in this browser, and nobody else can see them.',
  linkOnlyHere: 'On this simulated site, the link opens only in this browser.',
  storageBlocked: 'This browser blocks storage, so your tickets disappear when you close this tab.',
} as const;

export interface Message {
  title: string;
  text: string;
  action: { label: string; to: string };
}

const GO_HOME = { label: 'Go to the home page', to: '/' };

export const MESSAGES = {
  ticketNotInThisBrowser: {
    title: "This ticket isn't in this browser",
    text: "Payments on this site are simulated, and every visitor gets a private copy kept in their own browser. This ticket was made in another browser, on another device, or in a private window, so it can't be opened here.",
    action: { label: 'Try both sides yourself', to: '/both' },
  },
  ticketNotFound: {
    title: "We can't find this ticket",
    text: 'Check the link with the shop that sent it.',
    action: GO_HOME,
  },
  pageNotFound: {
    title: "This page doesn't exist",
    text: 'The address may be mistyped.',
    action: GO_HOME,
  },
  unexpected: {
    title: 'Something went wrong',
    text: 'Your tickets are safe. Go back to the home page and try again.',
    action: GO_HOME,
  },
} as const satisfies Record<string, Message>;

/** The line every page carries in its frame. Until we know, we say payments are simulated. */
export const modeNotice = (mode: ModeView | null): string =>
  mode?.payments === 'live' ? NOTICES.testnet : NOTICES.simulated;

/** Why a ticket link shows no ticket. */
export const missingTicket = (mode: ModeView | null): Message =>
  mode?.runsIn === 'backend' ? MESSAGES.ticketNotFound : MESSAGES.ticketNotInThisBrowser;

export const TRUST_POINTS = [
  'Neither side can spend a locked stub. Our service holds the secret that releases it.',
  'A shop that refuses to return a late stub gains nothing: the money still goes back when the lock ends.',
  'Our service and a shop acting together could cheat a customer.',
  "Before a lock and after a return, the customer's money sits on our node.",
  'In the demo we run both nodes, so this separation is designed but not yet real.',
] as const;

export const LIMITATIONS = [
  'Only the browser that locked the fee can tap "Collected" or "It isn\'t ready". If you lock it in one browser, such as WhatsApp\'s built-in one, and open the link in another, you can\'t challenge a false "Ready", and the shop is paid after the waiting period.',
  'A customer can falsely tap "It isn\'t ready" and get back stubs the shop had earned. The shop still holds the clothes but loses that part of the fee.',
  "The public site is simulated. No Fiber node is behind it, and each visitor's tickets exist only in their browser.",
  'We run both nodes in the demo. In real use a shop would run its own node or have one hosted for it.',
  'Purses are custodial: our node holds the money before a lock and after a return.',
  'If our service stays down past the end of a lock, the stub goes back to the customer even if the shop had earned it.',
  "The local run serves one computer. A customer's phone can't open its links without extra setup.",
  'About 25 tickets can be open at once per channel.',
  'No ticket can need its fee locked for longer than 13 days.',
  'Naira amounts are an example rate, and everything is test CKB.',
  'CKB itself does little here. Its role is opening and funding the payment channels. Locking, returning and paying the stubs all happen on Fiber, off the chain.',
] as const;
