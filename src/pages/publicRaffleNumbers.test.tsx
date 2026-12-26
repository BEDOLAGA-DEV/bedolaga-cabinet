// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { getPublicNumbers } = vi.hoisted(() => ({ getPublicNumbers: vi.fn() }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en-US' } }),
}));
vi.mock('@/api/raffles', () => ({ rafflesApi: { getPublicNumbers } }));
vi.mock('@/components/LanguageSwitcher', () => ({ default: () => null }));

import PublicRaffleNumbers from './PublicRaffleNumbers';

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/raffles/3/numbers']}>
        <Routes>
          <Route path="/raffles/:id/numbers" element={<PublicRaffleNumbers />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('публичный список номеров', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('показывает номера, выбывшие и ищет по коду', async () => {
    getPublicNumbers.mockResolvedValue({
      raffle_id: 3,
      title: 'New Year raffle',
      draw_at: '2027-01-01T18:00:00Z',
      completed_at: '2027-01-01T19:30:00Z',
      snapshot_hash: null,
      total: 2,
      items: [
        { live_number: 1, public_code: 'K7QM-2XAB', excluded: false },
        { live_number: 2, public_code: 'ZZZZ-9999', excluded: true },
      ],
    });
    renderPage();
    expect(await screen.findByText('New Year raffle')).toBeTruthy();
    expect(getPublicNumbers).toHaveBeenCalledWith(3, 'en');
    expect(screen.getByText('K7QM-2XAB')).toBeTruthy();
    expect(screen.getByText('raffle.publicNumbers.excluded')).toBeTruthy();

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'k7qm' } });
    expect(screen.getByText('K7QM-2XAB')).toBeTruthy();
    expect(screen.queryByText('ZZZZ-9999')).toBeNull();
  });

  it('404 numbers_not_published — понятное сообщение без повтора', async () => {
    getPublicNumbers.mockRejectedValue({
      isAxiosError: true,
      response: { status: 404, data: { detail: { code: 'numbers_not_published' } } },
    });
    renderPage();
    expect(await screen.findByText('raffle.publicNumbers.notPublished')).toBeTruthy();
    expect(screen.queryByText('common.retry')).toBeNull();
  });

  it('429 — просьба подождать', async () => {
    getPublicNumbers.mockRejectedValue({
      isAxiosError: true,
      response: { status: 429, data: { detail: { code: 'rate_limited' } } },
    });
    renderPage();
    expect(await screen.findByText('raffle.errors.rate_limited')).toBeTruthy();
  });
});
