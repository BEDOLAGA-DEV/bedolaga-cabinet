// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const openLink = vi.fn();
const createTopUp = vi.fn();

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: unknown) => (typeof fallback === 'string' ? fallback : key),
    i18n: { language: 'ru' },
  }),
}));
vi.mock('@/platform', () => ({
  usePlatform: () => ({
    openInvoice: vi.fn(),
    openTelegramLink: vi.fn(),
    openLink,
    platform: 'web',
  }),
  useHaptic: () => ({ notification: vi.fn(), impact: vi.fn(), selection: vi.fn() }),
}));
vi.mock('../hooks/useCurrency', () => ({
  useCurrency: () => ({
    formatAmount: (v: number) => String(v),
    currencySymbol: '₽',
    convertAmount: (v: number) => v,
    convertToRub: (v: number) => v,
    targetCurrency: 'RUB',
  }),
}));
vi.mock('../api/balance', () => ({
  balanceApi: {
    getPaymentMethods: vi.fn(async () => [
      {
        id: 'cashera',
        name: 'Cashera',
        description: null,
        min_amount_kopeks: 10000,
        max_amount_kopeks: 10000000,
        is_available: true,
        options: [{ id: 'sbp', name: 'СБП' }],
        quick_amounts: [],
        open_url_direct: true,
      },
    ]),
    getSavedCards: vi.fn(),
    createSavedCardTopUp: vi.fn(),
    createTopUp: (...args: unknown[]) => createTopUp(...args),
  },
}));

vi.mock('../utils/openPaymentUrl', () => ({ openPaymentUrl: vi.fn() }));
import { openPaymentUrl } from '../utils/openPaymentUrl';
import TopUpAmount from './TopUpAmount';
import { balanceApi } from '../api/balance';
import { loadTopUpPendingInfo } from '../utils/topUpStorage';

let testTime = Date.now();
beforeEach(() => {
  // Separate user attempts by more than the real payment rate-limit window.
  testTime += 31000;
  vi.spyOn(Date, 'now').mockReturnValue(testTime);
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

function renderPage(path = '/balance/top-up/cashera?amount=500') {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/balance/top-up/:methodId" element={<TopUpAmount />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function submit() {
  const button = await screen.findByRole('button', {
    name: /balance\.topUp|Пополнить|balance\.pay/i,
  });
  fireEvent.click(button);
}

it('показывает QR своего экрана оплаты и не уводит на страницу провайдера', async () => {
  createTopUp.mockResolvedValue({
    payment_id: '5',
    payment_url: 'https://pay.cashera.cash/x',
    amount_kopeks: 50000,
    amount_rubles: 500,
    status: 'pending',
    expires_at: null,
    qr_payload: 'https://qr.nspk.ru/AS1',
  });
  renderPage();
  await submit();

  expect(await screen.findByTestId('topup-qr')).toBeTruthy();
  // open_url_direct=true, но при QR автоматический переход не делается
  expect(openLink).not.toHaveBeenCalled();
});

it('без QR — прежнее поведение', async () => {
  createTopUp.mockResolvedValue({
    payment_id: '5',
    payment_url: 'https://pay.cashera.cash/x',
    amount_kopeks: 50000,
    amount_rubles: 500,
    status: 'pending',
    expires_at: null,
  });
  renderPage();
  await submit();

  await waitFor(() => expect(createTopUp).toHaveBeenCalled());
  expect(screen.queryByTestId('topup-qr')).toBeNull();
});

it('отправляет точный дробный минимум без потери копейки при ручном вводе', async () => {
  const methods = await balanceApi.getPaymentMethods();
  vi.mocked(balanceApi.getPaymentMethods).mockResolvedValueOnce(
    methods.map((method) => ({ ...method, min_amount_kopeks: 6407 })),
  );
  createTopUp.mockResolvedValue({
    payment_id: 'local-invoice',
    payment_url: 'https://example.com/pay',
    amount_kopeks: 6407,
    amount_rubles: 64.07,
    status: 'pending',
    expires_at: null,
  });
  renderPage();
  const input = await screen.findByRole('spinbutton');
  fireEvent.change(input, { target: { value: '64.07' } });
  await submit();
  await waitFor(() => expect(createTopUp).toHaveBeenCalledWith(6407, 'cashera', 'sbp'));
});

it('сохраняет настроенное имя метода на экране суммы и в данных платежа', async () => {
  const methods = await balanceApi.getPaymentMethods();
  vi.mocked(balanceApi.getPaymentMethods).mockResolvedValueOnce(
    methods.map((method) => ({ ...method, name: 'Configured Gateway' })),
  );
  createTopUp.mockResolvedValue({
    payment_id: 'local-name',
    payment_url: 'https://example.com/pay',
    amount_kopeks: 50000,
    amount_rubles: 500,
    status: 'pending',
    expires_at: null,
    qr_payload: 'https://qr.example/pay',
  });
  renderPage();
  expect(await screen.findByRole('heading', { name: 'Configured Gateway' })).toBeTruthy();
  await submit();
  await screen.findByTestId('topup-qr');
  expect(loadTopUpPendingInfo()?.method_name).toBe('Configured Gateway');
});

it('выбирает последний привязанный способ и отправляет выбранную сумму с нужного счёта', async () => {
  vi.mocked(balanceApi.getPaymentMethods).mockResolvedValueOnce([
    {
      id: 'yookassa',
      name: 'YooKassa',
      description: null,
      is_available: true,
      min_amount_kopeks: 100,
      max_amount_kopeks: 1000000,
      quick_amounts: [10000, 30000, 50000, 100000],
      options: ['sbp', 'card', 'link_method'].map((id) => ({ id, name: id })),
    },
  ]);
  vi.mocked(balanceApi.getSavedCards).mockResolvedValueOnce({
    recurrent_enabled: true,
    topup_enabled: true,
    cards: ['sbp', 'bank_card', 'alfa_pay'].map((method_type, i) => ({
      id: i + 1,
      method_type,
      title: null,
      card_last4: null,
      card_type: null,
      created_at: `2026-11-0${i + 1}T00:00:00Z`,
    })),
  });
  vi.mocked(balanceApi.createSavedCardTopUp).mockRejectedValueOnce(new Error('fixture'));
  renderPage('/balance/top-up/yookassa');
  const current = await screen.findByRole('button', { name: /Alfa Pay/ });
  expect(current.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(current);
  fireEvent.click(screen.getByRole('button', { name: 'balance.sbpLabel' }));
  for (const rub of [100, 300, 500, 1000]) expect(screen.getByText(String(rub))).toBeTruthy();
  fireEvent.click(screen.getByText('300'));
  expect(vi.mocked(balanceApi.createSavedCardTopUp)).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'balance.topUpByAmount' }));
  await waitFor(() => expect(balanceApi.createSavedCardTopUp).toHaveBeenCalledWith(30000, 1));
});

it.each([false, true])(
  'открывает универсальную оплату с привязкой (есть сохранённый способ: %s)',
  async (saved) => {
    vi.mocked(balanceApi.getPaymentMethods).mockResolvedValueOnce([
      {
        id: 'yookassa',
        name: 'YooKassa',
        is_available: true,
        description: null,
        min_amount_kopeks: 100,
        max_amount_kopeks: 1000000,
        quick_amounts: [30000],
        options: ['sbp', 'card', 'link_method'].map((id) => ({ id, name: id })),
      },
    ]);
    vi.mocked(balanceApi.getSavedCards).mockResolvedValueOnce({
      recurrent_enabled: true,
      topup_enabled: true,
      cards: saved
        ? [
            {
              id: 5,
              method_type: 'sbp',
              title: null,
              card_last4: null,
              card_type: null,
              created_at: '2026-12-01',
            },
          ]
        : [],
    });
    renderPage('/balance/top-up/yookassa');
    fireEvent.click(await screen.findByText('300'));
    if (saved) {
      fireEvent.click(await screen.findByRole('button', { name: 'balance.otherPaymentMethod' }));
    } else {
      const sbp = await screen.findByRole('button', { name: 'balance.sbpLabel' });
      expect(sbp.getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(screen.getByRole('button', { name: 'balance.savedCards.card' }));
      fireEvent.click(screen.getByRole('button', { name: 'balance.topUpByAmount' }));
    }
    await waitFor(() =>
      expect(createTopUp).toHaveBeenCalledWith(30000, 'yookassa', saved ? 'link_method' : 'card'),
    );
    expect(balanceApi.createSavedCardTopUp).not.toHaveBeenCalled();
  },
);

it.each([true, false])('honors YooKassa direct opening setting (%s)', async (direct) => {
  const [base] = await balanceApi.getPaymentMethods();
  vi.mocked(balanceApi.getPaymentMethods).mockResolvedValueOnce([
    { ...base, id: 'yookassa', open_url_direct: direct },
  ]);
  vi.mocked(balanceApi.getSavedCards).mockResolvedValueOnce({
    recurrent_enabled: true,
    topup_enabled: true,
    cards: [],
  });
  const url = 'https://example.com/checkout';
  createTopUp.mockResolvedValueOnce({ payment_id: 'test', payment_url: url, amount_kopeks: 50000 });
  renderPage('/balance/top-up/yookassa?amount=500');
  await submit();
  if (direct) {
    await waitFor(() => expect(openPaymentUrl).toHaveBeenCalledWith(url, 'web', openLink));
    expect(screen.queryByText('balance.openPaymentPage')).toBeNull();
  } else {
    const button = await screen.findByRole('button', { name: 'balance.openPaymentPage' });
    expect(openPaymentUrl).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(openLink).toHaveBeenCalledWith(url);
  }
});

const yookassaWithLinking = {
  id: 'yookassa',
  name: 'YooKassa',
  is_available: true,
  description: null,
  min_amount_kopeks: 100,
  max_amount_kopeks: 1000000,
  quick_amounts: [30000],
  options: ['sbp', 'card', 'link_method'].map((id) => ({ id, name: id })),
};

it('предлагает привязать способ уже при первой оплате', async () => {
  vi.mocked(balanceApi.getPaymentMethods).mockResolvedValueOnce([yookassaWithLinking]);
  vi.mocked(balanceApi.getSavedCards).mockResolvedValueOnce({
    recurrent_enabled: true,
    topup_enabled: true,
    cards: [],
  });
  renderPage('/balance/top-up/yookassa');
  fireEvent.click(await screen.findByText('300'));
  // Обычные СБП и карта остаются, отдельная кнопка открывает оплату с привязкой.
  expect(await screen.findByRole('button', { name: 'balance.sbpLabel' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'balance.payAndLinkMethod' }));
  await waitFor(() => expect(createTopUp).toHaveBeenCalledWith(30000, 'yookassa', 'link_method'));
  expect(balanceApi.createSavedCardTopUp).not.toHaveBeenCalled();
});

it('пока загружаются сохранённые способы, кнопка оплаты и выглядит неактивной', async () => {
  vi.mocked(balanceApi.getPaymentMethods).mockResolvedValueOnce([yookassaWithLinking]);
  vi.mocked(balanceApi.getSavedCards).mockReturnValueOnce(new Promise(() => {}));
  renderPage('/balance/top-up/yookassa?amount=300');
  const button = await screen.findByRole('button', { name: 'balance.topUpByAmount' });
  expect(button.hasAttribute('disabled')).toBe(true);
  expect(button.className).toContain('cursor-not-allowed');
});
