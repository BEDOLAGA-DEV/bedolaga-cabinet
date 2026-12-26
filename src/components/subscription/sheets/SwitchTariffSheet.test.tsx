// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { SwitchTariffSheet } from './SwitchTariffSheet';

let limits: Record<string, number> = {};
const switchTariff = vi.hoisted(() => vi.fn());

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, params?: object) => (params ? `${key} ${JSON.stringify(params)}` : key),
  }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
vi.mock('../../../hooks/useCurrency', () => ({
  useCurrency: () => ({ formatAmount: (value: number) => String(value), currencySymbol: '₽' }),
}));
vi.mock('../../../hooks/usePromoDiscount', () => ({
  usePromoDiscount: () => ({ applyPromoDiscount: (value: number) => value }),
}));
vi.mock('../../../api/subscription', () => ({
  subscriptionApi: {
    switchTariff,
    previewTariffSwitch: (_tariff: number, subscription: number) =>
      Promise.resolve({
        can_switch: true,
        current_tariff_id: subscription,
        current_tariff_name: `Source ${subscription}`,
        new_tariff_id: 9,
        new_tariff_name: 'Target',
        remaining_days: subscription,
        upgrade_cost_kopeks: subscription * 100,
        upgrade_cost_label: '',
        balance_kopeks: 100000,
        balance_label: '',
        has_enough_balance: true,
        missing_amount_kopeks: 0,
        missing_amount_label: '',
        is_upgrade: true,
        ...limits,
      }),
  },
}));

HTMLElement.prototype.scrollIntoView = () => {};
afterEach(() => {
  cleanup();
  limits = {};
});

it('recalculates the same target tariff when the selected source subscription changes', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const sheet = (subscriptionId: number) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SwitchTariffSheet
          open
          tariffId={9}
          subscriptionId={subscriptionId}
          tariffs={[]}
          onClose={() => {}}
          onExpiredFallback={() => {}}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const { rerender } = render(sheet(11));
  expect(await screen.findByText('Source 11')).toBeTruthy();
  rerender(sheet(22));
  expect(await screen.findByText('Source 22')).toBeTruthy();
  expect(screen.queryByText('Source 11')).toBeNull();
  expect(screen.getByText(/^22\s₽$/)).toBeTruthy();
  rerender(sheet(11));
  expect(await screen.findByText('Source 11')).toBeTruthy();
  expect(screen.queryByText('Source 22')).toBeNull();
  client.clear();
});

function renderSheet() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <SwitchTariffSheet
          open
          tariffId={9}
          subscriptionId={5}
          tariffs={[]}
          onClose={() => {}}
          onExpiredFallback={() => {}}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it('shows what stays after the switch and when kept devices are billed', async () => {
  limits = {
    new_traffic_limit_gb: 110,
    kept_traffic_gb: 10,
    current_device_limit: 6,
    new_device_limit: 2,
    extra_devices: 1,
    extra_devices_cost_kopeks: 0,
  };
  renderSheet();
  expect(await screen.findByText(/^110 /)).toBeTruthy();
  expect(screen.getByText('subscription.switchTariff.keptTraffic {"gb":10}')).toBeTruthy();
  expect(screen.getByText('subscription.switchTariff.keptDevices {"devices":1}')).toBeTruthy();
  expect(screen.getByText('subscription.switchTariff.fewerDevices {"from":6,"to":2}')).toBeTruthy();
  expect(screen.getByText(/addonsKept subscription\.switchTariff\.extraDevicesLater/)).toBeTruthy();
});

it('keeps the old notice when the bot does not report the resulting limits', async () => {
  renderSheet();
  expect(await screen.findByText('subscription.switchTariff.addonsNotice')).toBeTruthy();
  expect(screen.queryByText(/addonsKept/)).toBeNull();
});

it('confirms the terms on screen and shows new ones when they have changed', async () => {
  limits = { upgrade_cost_kopeks: 30000, current_device_limit: 4, new_device_limit: 4 };
  switchTariff.mockImplementationOnce(() => {
    limits = { upgrade_cost_kopeks: 57000, current_device_limit: 4, new_device_limit: 4 };
    const config = { headers: new AxiosHeaders() };
    return Promise.reject(
      new AxiosError('conflict', 'ERR_BAD_REQUEST', config, null, {
        status: 409,
        statusText: '',
        headers: {},
        config,
        data: { detail: { code: 'switch_terms_changed', message: 'changed' } },
      }),
    );
  });
  renderSheet();
  expect(await screen.findByText(/^300\s₽$/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'subscription.switchTariff.confirm' }));
  expect(await screen.findByText(/^570\s₽$/)).toBeTruthy();
  expect(switchTariff).toHaveBeenCalledTimes(1);
  expect(switchTariff).toHaveBeenCalledWith(9, 5, { upgradeCostKopeks: 30000, deviceLimit: 4 });
  expect(screen.getByRole('alert')).toBeTruthy();
});
