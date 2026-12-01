import { render as rtlRender, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type { Subscription, Tariff } from '@/types';
import { TariffPickerGrid } from './purchase/TariffPickerGrid';

/**
 * Обвязка для тестов сетки тарифов: карточка — это блок вокруг названия.
 *
 * Живёт отдельным файлом, а не внутри теста, потому что vi.mock поднимается
 * выше импортов и мок i18n из теста обязан примениться раньше, чем сюда
 * подтянется сама сетка.
 */

const base = (overrides: Partial<Tariff> & { id: number; name: string }): Tariff =>
  ({
    description: null,
    tier_level: 1,
    traffic_limit_gb: 100,
    traffic_limit_label: '100 ГБ',
    is_unlimited_traffic: false,
    device_limit: 1,
    extra_devices_count: 0,
    servers_count: 0,
    servers: [],
    periods: [],
    ...overrides,
  }) as unknown as Tariff;

export function render(
  tariffs: Array<Partial<Tariff> & { id: number; name: string }>,
  options: { currentTariffId?: number; subscription?: Partial<Subscription> } = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  rtlRender(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <TariffPickerGrid
          tariffs={tariffs.map(base)}
          subscription={
            options.subscription
              ? (options.subscription as never)
              : options.currentTariffId
                ? ({ tariff_id: options.currentTariffId, is_active: true } as never)
                : null
          }
          purchaseOptions={undefined}
          isTariffsMode
          isMultiTariff={false}
          onSelectTariff={() => {}}
          onSwitchTariff={() => {}}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** Строка тарифа в списке (радио) — ищется по названию. */
export function cardFor(name: string): HTMLElement {
  const card = screen.getByRole('radio', { name });
  if (!card) throw new Error(`не нашёл карточку тарифа ${name}`);
  return card;
}

/** Кнопка действия под списком — для выбранного тарифа. */
export function actionButton(): HTMLElement {
  const group = screen.getByRole('radiogroup');
  const buttons = group.querySelectorAll('button');
  return buttons[buttons.length - 1] as HTMLElement;
}
