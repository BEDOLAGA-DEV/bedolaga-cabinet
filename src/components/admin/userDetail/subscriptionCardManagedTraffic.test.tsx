// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { UserPanelInfo, UserSubscriptionInfo } from '@/api/adminUsers';
import { renderWithProviders } from '../dpichecker/testUtils';
import { SubscriptionCard, type SubscriptionCardActions } from './SubscriptionCard';

/**
 * Под учётом бота карточка показывает расход учёта, а не счётчик панели:
 * панель после докупок и календарных обновлений считает больше (68.9 из 60),
 * чем видит пользователь (18.9 из 60). Сырой счётчик остаётся подписанной строкой.
 */

vi.mock('react-i18next', async () => (await import('../dpichecker/testI18n')).i18nMock());
afterEach(cleanup);

const GB = 1024 ** 3;

const subscription = (extra: Partial<UserSubscriptionInfo> = {}): UserSubscriptionInfo => ({
  id: 7,
  status: 'active',
  is_trial: false,
  start_date: '2026-11-09T00:00:00Z',
  end_date: '2027-11-04T00:00:00Z',
  traffic_limit_gb: 60,
  traffic_used_gb: 18.9,
  device_limit: 3,
  tariff_id: 1,
  tariff_name: 'Plan',
  autopay_enabled: false,
  sbp_recurring_status: null,
  sbp_recurring_id: null,
  is_active: true,
  days_remaining: 300,
  purchased_traffic_gb: 0,
  traffic_purchases: [],
  ...extra,
});

const panel: UserPanelInfo = {
  found: true,
  trojan_password: null,
  vless_uuid: null,
  ss_password: null,
  subscription_url: null,
  happ_link: null,
  used_traffic_bytes: Math.round(68.9 * GB),
  lifetime_used_traffic_bytes: Math.round(200 * GB),
  traffic_limit_bytes: Math.round(110 * GB),
  first_connected_at: null,
  online_at: null,
  last_connected_node_uuid: null,
  last_connected_node_name: null,
};

function renderCard(sub: UserSubscriptionInfo) {
  return renderWithProviders(
    <SubscriptionCard
      sub={sub}
      tariffs={[]}
      currentTariff={null}
      panelInfo={panel}
      lastPayment={null}
      canManage={false}
      busy={false}
      openPanel={null}
      onOpenPanel={() => {}}
      actions={{} as SubscriptionCardActions}
    />,
  );
}

it('managed: расход из учёта бота и отдельная строка со счётчиком панели', () => {
  renderCard(subscription({ traffic_accounting_mode: 'managed', traffic_remaining_gb: 41.1 }));
  expect(screen.getByText(/18[.,]9/)).toBeTruthy();
  expect(screen.queryByText(/68[.,]9\s*\/|68[.,]9 из/)).toBeNull();
  expect(screen.getByText(/Счётчик панели: 68[.,]9 ГБ/)).toBeTruthy();
});

it('legacy: как раньше — расход из счётчика панели, без строки счётчика', () => {
  renderCard(subscription());
  expect(screen.getByText(/68[.,]9/)).toBeTruthy();
  expect(screen.queryByText(/Счётчик панели/)).toBeNull();
});
