// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { PlatformProvider } from '@/platform/PlatformProvider';
import { afterEach, expect, it, vi } from 'vitest';
import type { TariffDetail } from '@/api/tariffs';

/**
 * `allow_traffic_topup` — докупка из общих пакетов бота (классический режим).
 * Это не `traffic_topup_enabled`: у тарифа есть оба флага. На создании дефолт
 * true, как на бэкенде; на правке переключатель показывает сохранённое значение.
 */

import ruLocale from '@/locales/ru.json';

function resolveRu(key: string): string | undefined {
  const value = key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], ruLocale);
  return typeof value === 'string' ? value : undefined;
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      (resolveRu(key) ?? key).replace(/{{(\w+)}}/g, (_m, name) => String(options?.[name] ?? '')),
    i18n: { language: 'ru', changeLanguage: () => Promise.resolve() },
  }),
  Trans: ({ children }: { children?: unknown }) => children ?? null,
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

const stored: Partial<TariffDetail> = {
  id: 7,
  name: 'Базовый',
  description: '',
  is_active: true,
  is_highlighted: false,
  is_daily: false,
  traffic_limit_gb: 100,
  device_limit: 1,
  device_price_kopeks: 0,
  max_device_limit: 0,
  tier_level: 1,
  period_prices: [{ days: 30, price_kopeks: 39900 }],
  highlight_period_days: null,
  allowed_squads: [],
  external_squad_uuid: null,
  promo_groups: [],
  daily_price_kopeks: 0,
  lava_product_id: null,
  allow_traffic_topup: false,
  traffic_topup_enabled: true,
  max_topup_traffic_gb: 0,
  traffic_topup_packages: { '10': 10000 },
  traffic_reset_mode: null,
  show_in_gift: true,
};

const sent: Record<string, unknown>[] = [];

vi.mock('@/api/tariffs', () => ({
  tariffsApi: {
    getServers: () => Promise.resolve([]),
    getExternalSquads: () => Promise.resolve([]),
    getPromoGroups: () => Promise.resolve([]),
    getTariff: () => Promise.resolve(stored),
    createTariff: (payload: Record<string, unknown>) => {
      sent.push(payload);
      return Promise.resolve({ id: 1 });
    },
    updateTariff: (_id: number, payload: Record<string, unknown>) => {
      sent.push(payload);
      return Promise.resolve(stored);
    },
  },
}));

import AdminTariffCreate from './AdminTariffCreate';

afterEach(() => {
  sent.length = 0;
  cleanup();
});

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <PlatformProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/admin/tariffs/create" element={<AdminTariffCreate />} />
            <Route path="/admin/tariffs/:id/edit" element={<AdminTariffCreate />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </PlatformProvider>,
  );
}

const label = resolveRu('admin.tariffs.allowTrafficTopupLabel') as string;

async function topupSwitch(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByText(resolveRu('admin.tariffs.tabExtra') as string));
  return screen.getByRole('switch', { name: label });
}

async function save() {
  fireEvent.click(screen.getByText(resolveRu('admin.tariffs.tabBasic') as string));
  fireEvent.click(screen.getByText(resolveRu('admin.tariffs.saveButton') as string));
  await waitFor(() => expect(sent.length).toBe(1));
  return sent[0];
}

async function createWithPeriod() {
  renderAt('/admin/tariffs/create');
  fireEvent.click(screen.getByText(resolveRu('admin.tariffs.periodTariff') as string));
  fireEvent.click(await screen.findByText(resolveRu('admin.tariffs.tabPeriods') as string));
  const days = screen.getByText(resolveRu('admin.tariffs.daysLabel') as string);
  fireEvent.change(days.parentElement?.querySelector('input') as HTMLInputElement, {
    target: { value: '30' },
  });
  const price = screen.getAllByText(resolveRu('admin.tariffs.priceLabel') as string)[0];
  fireEvent.change(price.parentElement?.querySelector('input') as HTMLInputElement, {
    target: { value: '399' },
  });
  fireEvent.click(screen.getByText(resolveRu('admin.tariffs.addButton') as string));
  await screen.findByText(`30 ${resolveRu('admin.tariffs.daysShort')}`);
  fireEvent.click(screen.getByText(resolveRu('admin.tariffs.tabBasic') as string));
  fireEvent.change(document.getElementById('tariff-name') as HTMLInputElement, {
    target: { value: 'Базовый' },
  });
}

it('на создании переключатель включён и уходит true', async () => {
  await createWithPeriod();
  expect((await topupSwitch()).getAttribute('aria-checked')).toBe('true');

  const payload = await save();

  expect(payload.allow_traffic_topup).toBe(true);
});

it('на создании выключенный переключатель уходит false', async () => {
  await createWithPeriod();
  fireEvent.click(await topupSwitch());

  const payload = await save();

  expect(payload.allow_traffic_topup).toBe(false);
});

it('на правке показывает сохранённое значение и не трогает traffic_topup_enabled', async () => {
  renderAt('/admin/tariffs/7/edit');
  await screen.findByDisplayValue('Базовый');
  const toggle = await topupSwitch();
  expect(toggle.getAttribute('aria-checked')).toBe('false');

  fireEvent.click(toggle);
  const payload = await save();

  expect(payload.allow_traffic_topup).toBe(true);
  expect(payload.traffic_topup_enabled).toBe(true);
});
