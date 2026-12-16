/** Every address in the product. The router uses the patterns; links use the functions. */
export const ROUTES = {
  home: '/',
  shop: '/shop',
  newTicket: '/shop/new',
  shopTicket: '/shop/t/:ticketId',
  customerTicket: '/t/:ticketId',
  receipt: '/t/:ticketId/receipt',
  bothStart: '/both',
  both: '/both/:ticketId',
  howItWorks: '/how-it-works',
} as const;

export const pathTo = {
  shopTicket: (id: string): string => `/shop/t/${encodeURIComponent(id)}`,
  customerTicket: (id: string): string => `/t/${encodeURIComponent(id)}`,
  receipt: (id: string): string => `/t/${encodeURIComponent(id)}/receipt`,
  both: (id: string): string => `/both/${encodeURIComponent(id)}`,
};

/** The full link a shop copies and sends to its customer. */
export const ticketLink = (id: string, origin: string = window.location.origin): string =>
  origin + pathTo.customerTicket(id);
