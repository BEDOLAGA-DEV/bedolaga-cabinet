// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PurchaseStatus } from '../api/landings';
import GiftClaim from './GiftClaim';

const TOKEN = 'g'.repeat(64);
const landing = vi.hoisted(() => ({ getGiftClaim: vi.fn(), claimGift: vi.fn() }));
const gift = vi.hoisted(() => ({ activateGiftCode: vi.fn() }));
const autoLogin = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ isAuthenticated: false }));
vi.mock('../api/landings', () => ({ landingApi: landing }));
vi.mock('../api/gift', () => ({ giftApi: gift }));
vi.mock('../api/auth', () => ({ authApi: { autoLogin } }));
vi.mock('../store/auth', () => ({
  useAuthStore: (select: (state: typeof auth) => unknown) => select(auth),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

function claimable(): PurchaseStatus {
  return {
    status: 'paid',
    subscription_url: null,
    subscription_crypto_link: null,
    is_gift: true,
    contact_value: null,
    recipient_contact_value: null,
    period_days: 30,
    tariff_name: 'Gift',
    gift_message: null,
    contact_type: 'email',
    cabinet_email: null,
    cabinet_password: null,
    auto_login_token: null,
    recipient_in_bot: null,
    bot_link: null,
    is_claimable: true,
    claim_url: null,
    bot_claim_link: 'https://t.me/bot?start=GIFT_x',
  };
}

const existingAccount = {
  status: 'paid',
  tariff_name: 'Gift',
  period_days: 30,
  subscription_url: null,
  subscription_crypto_link: null,
  auto_login_token: null,
  account_login_required: true,
};

function LoginProbe() {
  const location = useLocation();
  return <h1>Login from {(location.state as { from?: string } | null)?.from}</h1>;
}

let client: QueryClient;
function mount() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/buy/gift/${TOKEN}`]}>
        <Routes>
          <Route path="/buy/gift/:token" element={<GiftClaim />} />
          <Route path="/login" element={<LoginProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function claimWithEmail() {
  fireEvent.click(await screen.findByRole('button', { name: 'landing.giftClaim.activateWeb' }));
  fireEvent.change(screen.getByLabelText('landing.giftClaim.emailLabel'), {
    target: { value: 'owner@example.com' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'landing.giftClaim.claimNow' }));
  await screen.findByRole('heading', { name: 'landing.accountLoginRequiredTitle' });
}

beforeEach(() => {
  auth.isAuthenticated = false;
  for (const fn of [landing.getGiftClaim, landing.claimGift, gift.activateGiftCode, autoLogin]) {
    fn.mockReset();
  }
  landing.getGiftClaim.mockResolvedValue(claimable());
});
afterEach(() => {
  cleanup();
  client.clear();
});

it('sends the owner of an existing email to sign in or to the bot, without a link or auto-login', async () => {
  landing.claimGift.mockResolvedValueOnce(existingAccount);
  mount();
  await claimWithEmail();
  expect(
    await screen.findByRole('heading', { name: 'landing.accountLoginRequiredTitle' }),
  ).toBeTruthy();
  expect(landing.claimGift).toHaveBeenCalledWith(TOKEN, 'owner@example.com', undefined);
  expect(autoLogin).not.toHaveBeenCalled();
  expect(screen.getByRole('link', { name: 'landing.openBot' }).getAttribute('href')).toBe(
    'https://t.me/bot?start=GIFT_x',
  );
  fireEvent.click(screen.getByRole('button', { name: 'landing.signIn' }));
  expect(
    await screen.findByRole('heading', { name: `Login from /buy/gift/${TOKEN}` }),
  ).toBeTruthy();
});

it('lets the signed-in owner accept the gift with the link token as the code', async () => {
  auth.isAuthenticated = true;
  landing.claimGift.mockResolvedValueOnce(existingAccount);
  gift.activateGiftCode.mockResolvedValueOnce({ status: 'activated' });
  mount();
  await claimWithEmail();
  fireEvent.click(await screen.findByRole('button', { name: 'gift.activateSignedIn' }));
  expect(await screen.findByRole('heading', { name: 'gift.activateSuccess' })).toBeTruthy();
  expect(gift.activateGiftCode).toHaveBeenCalledWith(TOKEN, undefined);
});

it('offers the signed-in activation right away after returning from sign-in', async () => {
  auth.isAuthenticated = true;
  gift.activateGiftCode.mockResolvedValueOnce({ status: 'activated' });
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'gift.activateSignedIn' }));
  expect(await screen.findByRole('heading', { name: 'gift.activateSuccess' })).toBeTruthy();
  expect(landing.claimGift).not.toHaveBeenCalled();
});

it('shows the activation error and keeps the button', async () => {
  auth.isAuthenticated = true;
  landing.claimGift.mockResolvedValueOnce(existingAccount);
  const headers = new AxiosHeaders();
  gift.activateGiftCode.mockRejectedValueOnce(
    new AxiosError(
      'x',
      'ERR',
      { headers },
      {},
      {
        status: 400,
        statusText: '',
        headers,
        config: { headers },
        data: { detail: 'Some unknown failure' },
      },
    ),
  );
  mount();
  await claimWithEmail();
  fireEvent.click(await screen.findByRole('button', { name: 'gift.activateSignedIn' }));
  expect(await screen.findByText('Some unknown failure')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'gift.activateSignedIn' })).toBeTruthy();
});

it('asks the signed-in owner which subscription gets the days when the tariff is live', async () => {
  auth.isAuthenticated = true;
  const headers = new AxiosHeaders();
  gift.activateGiftCode
    .mockRejectedValueOnce(
      new AxiosError(
        'x',
        'ERR',
        { headers },
        {},
        {
          status: 409,
          statusText: '',
          headers,
          config: { headers },
          data: {
            detail: {
              code: 'tariff_choice_required',
              subscriptions: [{ id: 7, end_date: '2027-01-10T00:00:00+00:00' }],
            },
          },
        },
      ),
    )
    .mockResolvedValueOnce({ status: 'activated' });
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'gift.activateSignedIn' }));
  fireEvent.click(await screen.findByRole('button', { name: 'subscription.copies.addToUntil' }));
  expect(await screen.findByRole('heading', { name: 'gift.activateSuccess' })).toBeTruthy();
  expect(gift.activateGiftCode).toHaveBeenNthCalledWith(2, TOKEN, { target_subscription_id: 7 });
});

it('says the money was returned instead of blaming the payment for a refunded gift', async () => {
  landing.getGiftClaim.mockResolvedValue({
    ...claimable(),
    status: 'failed',
    is_claimable: false,
    refunded: true,
  });
  mount();
  expect(await screen.findByText('apiErrors.purchaseRefunded')).toBeTruthy();
  expect(screen.queryByText('landing.giftClaim.failedDesc')).toBeNull();
});
