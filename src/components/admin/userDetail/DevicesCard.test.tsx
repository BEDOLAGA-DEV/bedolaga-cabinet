// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PlatformProvider } from '@/platform';
import { type DeviceRow, DevicesCard } from './DevicesCard';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, params?: { date?: string }) =>
      params?.date ? `${key.split('.').pop()} ${params.date}` : key,
  }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
vi.mock('@/utils/format', () => ({ formatShortDate: (date: string) => date.slice(0, 10) }));

afterEach(cleanup);

const device: DeviceRow = {
  hwid: 'hwid-1',
  platform: 'iOS',
  device_model: 'iPhone 15',
  created_at: '2026-11-29T10:00:00Z',
};

function renderCard(row: DeviceRow) {
  render(
    <PlatformProvider>
      <DevicesCard
        devices={[row]}
        loading={false}
        limit={5}
        busy={false}
        canManage
        onRename={async () => true}
        onDelete={async () => true}
        onResetAll={async () => true}
      />
    </PlatformProvider>,
  );
}

it('shows the client app next to the name and both dates', () => {
  renderCard({ ...device, client_app: 'Happ 4.12.0', updated_at: '2027-01-02T10:00:00Z' });
  expect(screen.getByText('Happ 4.12.0')).toBeTruthy();
  expect(screen.getByText('deviceSince 2026-11-29', { exact: false })).toBeTruthy();
  expect(screen.getByText('deviceUpdated 2027-01-02', { exact: false })).toBeTruthy();
});

it('works with a bot that does not send the app and the update date yet', () => {
  renderCard(device);
  expect(screen.getByText('iPhone 15')).toBeTruthy();
  expect(screen.getByText('deviceSince 2026-11-29', { exact: false })).toBeTruthy();
  expect(screen.queryByText('deviceUpdated', { exact: false })).toBeNull();
});
