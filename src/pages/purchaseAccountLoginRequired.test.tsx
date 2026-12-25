// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PurchaseStatus } from '../api/landings';
import PurchaseSuccess from './PurchaseSuccess';

const api = vi.hoisted(() => ({
  getPurchaseStatus: vi.fn(),
  activatePurchase: vi.fn(),
  activateMyPurchase: vi.fn(),
}));
const auth = vi.hoisted(() => ({ isAuthenticated: false }));
vi.mock('../api/landings', () => ({ landingApi: api }));
vi.mock('../store/auth', () => ({
  useAuthStore: (select: (state: typeof auth) => unknown) => select(auth),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

function purchase(overrides: Partial<PurchaseStatus> = {}): PurchaseStatus {
  return {
    status: 'pending_activation',
    subscription_url: null,
    subscription_crypto_link: null,
    is_gift: false,
    contact_value: 'ow***@example.com',
    recipient_contact_value: null,
    period_days: 30,
    tariff_name: 'Base',
    gift_message: null,
    contact_type: 'email',
    cabinet_email: null,
    cabinet_password: null,
    auto_login_token: null,
    recipient_in_bot: null,
    bot_link: 'https://t.me/bot',
    is_claimable: false,
    claim_url: null,
    bot_claim_link: null,
    account_login_required: true,
    separate_account: false,
    ...overrides,
  };
}

function axiosError(status: number, detail: unknown): AxiosError {
  const headers = new AxiosHeaders();
  const config = { headers };
  return new AxiosError(
    'Request failed',
    'ERR_BAD_REQUEST',
    config,
    {},
    {
      status,
      statusText: '',
      headers,
      config,
      data: { detail },
    },
  );
}

function LoginProbe() {
  const location = useLocation();
  return <h1>Login from {(location.state as { from?: string } | null)?.from}</h1>;
}

let client: QueryClient;
function mount() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/buy/success/tok']}>
        <Routes>
          <Route path="/buy/success/:token" element={<PurchaseSuccess />} />
          <Route path="/login" element={<LoginProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  auth.isAuthenticated = false;
  for (const fn of Object.values(api)) fn.mockReset();
});
afterEach(() => {
  cleanup();
  client.clear();
});

it('asks a signed-out visitor to sign in and hides the bot for a waiting purchase', async () => {
  api.getPurchaseStatus.mockResolvedValue(purchase());
  mount();
  expect(
    await screen.findByRole('heading', { name: 'landing.accountLoginRequiredTitle' }),
  ).toBeTruthy();
  expect(screen.getByText('landing.accountLoginRequiredPendingText')).toBeTruthy();
  expect(screen.queryByText('landing.openBot')).toBeNull();
  expect(screen.queryByRole('button', { name: 'landing.activateNow' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'landing.signIn' }));
  expect(await screen.findByRole('heading', { name: 'Login from /buy/success/tok' })).toBeTruthy();
});

it('offers the bot for a delivered purchase', async () => {
  api.getPurchaseStatus.mockResolvedValue(purchase({ status: 'delivered' }));
  mount();
  expect(await screen.findByText('landing.accountLoginRequiredText')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'landing.openBot' }).getAttribute('href')).toBe(
    'https://t.me/bot',
  );
});

it('lets the signed-in owner pick a subscription after 409 tariff_choice_required', async () => {
  auth.isAuthenticated = true;
  api.getPurchaseStatus.mockResolvedValue(purchase());
  api.activateMyPurchase.mockRejectedValueOnce(
    axiosError(409, {
      code: 'tariff_choice_required',
      message: 'Tariff is already active',
      subscriptions: [{ id: 42, end_date: '2027-03-01T00:00:00+00:00' }],
    }),
  );
  api.activateMyPurchase.mockResolvedValueOnce(
    purchase({
      status: 'delivered',
      account_login_required: false,
      subscription_url: 'https://vpn.example/sub/owner',
    }),
  );
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'landing.signInToActivate' }));
  expect(await screen.findByText('subscription.copies.activationQuestion')).toBeTruthy();
  expect(api.activateMyPurchase).toHaveBeenCalledWith('tok', undefined);

  fireEvent.click(screen.getByRole('button', { name: 'subscription.copies.addToUntil' }));
  expect(await screen.findByRole('heading', { name: 'landing.purchaseSuccess' })).toBeTruthy();
  expect(api.activateMyPurchase).toHaveBeenLastCalledWith('tok', { target_subscription_id: 42 });
  expect(screen.getByRole('button', { name: 'landing.copyLink' })).toBeTruthy();
  expect(api.activatePurchase).not.toHaveBeenCalled();
});

it('activates a separate copy when the owner chooses it', async () => {
  auth.isAuthenticated = true;
  api.getPurchaseStatus.mockResolvedValue(purchase());
  api.activateMyPurchase
    .mockRejectedValueOnce(
      axiosError(409, {
        code: 'tariff_choice_required',
        subscriptions: [{ id: 42, end_date: '2027-03-01T00:00:00+00:00' }],
      }),
    )
    .mockResolvedValueOnce(purchase({ status: 'delivered', account_login_required: false }));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'landing.signInToActivate' }));
  fireEvent.click(await screen.findByRole('button', { name: 'subscription.copies.separate' }));
  expect(await screen.findByRole('heading', { name: 'landing.purchaseSuccess' })).toBeTruthy();
  expect(api.activateMyPurchase).toHaveBeenLastCalledWith('tok', { as_copy: true });
});

it('switches to the sign-in screen when public activation answers 403 account_login_required', async () => {
  api.getPurchaseStatus
    .mockResolvedValueOnce(purchase({ account_login_required: false }))
    .mockResolvedValue(purchase());
  api.activatePurchase.mockRejectedValueOnce(
    axiosError(403, {
      code: 'account_login_required',
      message: 'This purchase is credited to an existing account.',
    }),
  );
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'landing.activateNow' }));
  expect(
    await screen.findByRole('heading', { name: 'landing.accountLoginRequiredTitle' }),
  ).toBeTruthy();
  expect(api.getPurchaseStatus).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('button', { name: 'landing.signIn' })).toBeTruthy();
});
