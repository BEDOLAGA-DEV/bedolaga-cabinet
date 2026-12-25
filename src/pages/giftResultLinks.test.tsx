// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import GiftResult from './GiftResult';

/** The bot refuses a claim link built from the 12-character display id. */
const LONG = `GIFT_${'a'.repeat(59)}`;

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
vi.mock('../api/branding', () => ({
  brandingApi: { getTelegramWidgetConfig: async () => ({ bot_username: 'test_bot' }) },
}));
vi.mock('../api/gift', () => ({
  giftApi: {
    getPurchaseStatus: async () => ({
      status: 'paid',
      is_gift: true,
      is_code_only: true,
      is_claimable: true,
      purchase_token: 'aaaaaaaaaaaa',
      tariff_name: 'Test',
      period_days: 30,
      gift_code: LONG,
      bot_claim_url: `https://t.me/test_bot?start=${LONG}`,
      cabinet_claim_url: `https://cabinet.test/gift?tab=activate&code=${LONG}`,
    }),
  },
}));
afterEach(cleanup);

it('shows the links from the server after a gift is paid', async () => {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={['/gift/result?token=aaaaaaaaaaaa']}>
        <GiftResult />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(await screen.findByText(`https://t.me/test_bot?start=${LONG}`)).toBeTruthy();
  expect(screen.getByText(`https://cabinet.test/gift?tab=activate&code=${LONG}`)).toBeTruthy();
  expect(screen.getByText(LONG)).toBeTruthy();
});
