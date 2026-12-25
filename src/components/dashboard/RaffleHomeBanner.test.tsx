// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { getSummary } = vi.hoisted(() => ({ getSummary: vi.fn() }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'ru' } }),
}));
vi.mock('@/api/raffles', () => ({ rafflesApi: { getSummary } }));

import { RAFFLE_BANNER_DISMISSED_STORAGE } from '@/utils/raffle';
import RaffleHomeBanner from './RaffleHomeBanner';

const banner = (over: Record<string, unknown> = {}) => ({
  id: 3,
  title: 'Новогодний розыгрыш',
  status: 'active',
  banner_url: null,
  accrual_ends_at: '2026-12-31T21:00:00Z',
  draw_at: '2027-01-01T18:00:00Z',
  stream_url: null,
  my_tickets: { total: 6, active: 5, pending_profile: 1, won: 0 },
  ...over,
});

function renderBanner() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RaffleHomeBanner />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('баннер розыгрыша на главной', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('ведёт в карточку розыгрыша и показывает мои билеты', async () => {
    getSummary.mockResolvedValue({
      enabled: true,
      has_visible: true,
      active_id: 3,
      banner: banner(),
    });
    renderBanner();
    expect(await screen.findByText('Новогодний розыгрыш')).toBeTruthy();
    expect(screen.getByTestId('raffle-home-banner').getAttribute('href')).toBe('/raffles/3');
    expect(screen.getByText('raffle.banner.active')).toBeTruthy();
    expect(screen.getByText('raffle.banner.tickets')).toBeTruthy();
    expect(screen.getByText(/raffle\.pendingProfileCount/)).toBeTruthy();
    // Без картинки — значок вместо баннера.
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('замороженный розыгрыш: «номера присвоены»', async () => {
    getSummary.mockResolvedValue({
      enabled: true,
      has_visible: true,
      active_id: 3,
      banner: banner({
        status: 'frozen',
        my_tickets: { total: 0, active: 0, pending_profile: 0, won: 0 },
      }),
    });
    renderBanner();
    expect(await screen.findByText('raffle.banner.frozen')).toBeTruthy();
    expect(screen.getByText('raffle.banner.noTicketsFrozen')).toBeTruthy();
  });

  it('нет баннера, модуль выключен или старый бэкенд — ничего не рисует', async () => {
    getSummary.mockResolvedValue({
      enabled: true,
      has_visible: false,
      active_id: null,
      banner: null,
    });
    const { container } = renderBanner();
    await vi.waitFor(() => expect(getSummary).toHaveBeenCalled());
    expect(container.innerHTML).toBe('');

    cleanup();
    getSummary.mockResolvedValue({
      enabled: false,
      has_visible: true,
      active_id: 3,
      banner: banner(),
    });
    renderBanner();
    await vi.waitFor(() => expect(getSummary).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('raffle-home-banner')).toBeNull();

    cleanup();
    getSummary.mockResolvedValue({ enabled: true, has_visible: true, active_id: 3 });
    renderBanner();
    await vi.waitFor(() => expect(getSummary).toHaveBeenCalledTimes(3));
    expect(screen.queryByTestId('raffle-home-banner')).toBeNull();
  });

  it('крестик скрывает баннер до смены статуса розыгрыша', async () => {
    getSummary.mockResolvedValue({
      enabled: true,
      has_visible: true,
      active_id: 3,
      banner: banner(),
    });
    renderBanner();
    fireEvent.click(await screen.findByLabelText('raffle.banner.dismiss'));
    expect(screen.queryByTestId('raffle-home-banner')).toBeNull();
    expect(JSON.parse(localStorage.getItem(RAFFLE_BANNER_DISMISSED_STORAGE) ?? '[]')).toEqual([
      '3:active',
    ]);

    cleanup();
    renderBanner();
    await vi.waitFor(() => expect(getSummary).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('raffle-home-banner')).toBeNull();

    cleanup();
    getSummary.mockResolvedValue({
      enabled: true,
      has_visible: true,
      active_id: 3,
      banner: banner({ status: 'frozen' }),
    });
    renderBanner();
    expect(await screen.findByTestId('raffle-home-banner')).toBeTruthy();
  });
});
