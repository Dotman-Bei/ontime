import { Route, Routes } from 'react-router';
import { MESSAGES } from '../client/notices.ts';
import { ROUTES } from '../client/routes.ts';
import { BothPage } from './both-page.tsx';
import { BothStartPage } from './both-start-page.tsx';
import { CustomerPage } from './customer-page.tsx';
import { Frame } from './frame.tsx';
import { HomePage } from './home-page.tsx';
import { HowItWorksPage } from './how-it-works-page.tsx';
import { MessageSheet } from './messages.tsx';
import { NewTicketPage } from './new-ticket-page.tsx';
import { ReceiptPage } from './receipt-page.tsx';
import { ShopPage } from './shop-page.tsx';
import { ShopTicketPage } from './shop-ticket-page.tsx';

/** Every page, inside the binder. */
export function Pages() {
  return (
    <Frame>
      <Routes>
        <Route path={ROUTES.customerTicket} element={<CustomerPage />} />
        <Route path={ROUTES.shopTicket} element={<ShopTicketPage />} />
        <Route path={ROUTES.bothStart} element={<BothStartPage />} />
        <Route path={ROUTES.both} element={<BothPage />} />
        <Route path={ROUTES.receipt} element={<ReceiptPage />} />
        <Route path={ROUTES.shop} element={<ShopPage />} />
        <Route path={ROUTES.newTicket} element={<NewTicketPage />} />
        <Route path={ROUTES.home} element={<HomePage />} />
        <Route path={ROUTES.howItWorks} element={<HowItWorksPage />} />
        <Route path="*" element={<MessageSheet message={MESSAGES.pageNotFound} />} />
      </Routes>
    </Frame>
  );
}
