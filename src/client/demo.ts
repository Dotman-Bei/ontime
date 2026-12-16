import { Refusal } from '../core/errors.ts';
import type { ShopView } from '../core/views.ts';
import type { OnTimeApi } from './api.ts';

export type DemoStep = 'signing_up' | 'opening_channel' | 'writing_ticket';

export const DEMO_SHOP = { name: 'Bimbo Laundry', trade: 'laundry' } as const;
export const DEMO_TICKET = {
  job: 'Bag of laundry, express return',
  customerName: null,
  feeNaira: 5000,
  schedule: { kind: 'demo' },
} as const;

const LOOK_AGAIN_MS = 300;

/** Gets this browser from nothing to a demo ticket that is ready to lock. Returns the ticket's id. */
export async function startDemo(api: OnTimeApi, onStep: (step: DemoStep) => void): Promise<string> {
  let shop: ShopView | null = await api.shop();
  if (!shop) {
    onStep('signing_up');
    shop = await api.signUpShop(DEMO_SHOP);
  }
  while (shop.channel !== 'ready') {
    if (shop.channel === 'unreachable') throw new Refusal('network_unreachable');
    if (shop.channel === 'failed') throw new Refusal('channel_not_ready');
    onStep('opening_channel');
    await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN_MS));
    shop = await api.shop();
    if (!shop) throw new Refusal('needs_shop');
  }
  onStep('writing_ticket');
  return (await api.createTicket(DEMO_TICKET)).id;
}
