// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveState } from '@/api/raffles';
import { usePermissionStore } from '@/store/permissions';

const { api } = vi.hoisted(() => ({
  api: {
    live: vi.fn(),
    lookup: vi.fn(),
    fixWinner: vi.fn(),
    contacts: vi.fn(),
    profileLink: vi.fn(),
  },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && 'number' in opts ? `${key}:${opts.number}` : key,
  }),
}));
vi.mock('@/api/raffles', () => ({ adminRafflesApi: api }));
vi.mock('@/hooks/useWebSocket', () => ({ useWebSocket: () => ({ isConnected: false }) }));

import AdminRaffleLive from './AdminRaffleLive';

const LIVE: LiveState = {
  raffle_id: 3,
  title: 'Новогодний розыгрыш',
  status: 'frozen',
  draw_at: '2027-01-01T18:00:00Z',
  stream_url: null,
  total_entries: 50,
  range: { min: 1, max: 50 },
  excluded_numbers: [7],
  snapshot_hash: 'abc',
  one_prize_per_user: true,
  prizes: [
    {
      id: 7,
      title: 'iPhone',
      quantity: 2,
      slots: [
        { slot_no: 1, winner_id: 15, live_number: 12, needs_redraw: false },
        { slot_no: 2, winner_id: null, live_number: null, needs_redraw: false },
      ],
    },
  ],
};

function found(lookupId: number, n: number) {
  return {
    lookup_id: lookupId,
    input_normalized: String(n),
    live_number: n,
    result: 'found',
    card: { live_number: n, public_code: `CODE-${n}` },
  };
}

function conflict(code: string): AxiosError {
  const headers = new AxiosHeaders();
  const config = { headers };
  return new AxiosError(
    '409',
    'ERR_BAD_REQUEST',
    config,
    {},
    {
      status: 409,
      statusText: 'Conflict',
      headers,
      config,
      data: { detail: { code } },
    },
  );
}

const posted: unknown[] = [];
class FakeChannel {
  onmessage: ((e: MessageEvent) => void) | null = null;
  constructor(public name: string) {}
  postMessage(message: unknown) {
    posted.push(message);
  }
  close() {}
}

function renderLive() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/raffles/3/live']}>
        <Routes>
          <Route path="/admin/raffles/:id/live" element={<AdminRaffleLive />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function search(value: string) {
  fireEvent.change(screen.getByLabelText('admin.raffles.live.inputLabel'), { target: { value } });
  fireEvent.click(screen.getByText('admin.raffles.live.find'));
}

describe('эфирная панель розыгрыша', () => {
  const popup = { close: vi.fn() };
  let openSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    posted.length = 0;
    vi.stubGlobal('BroadcastChannel', FakeChannel);
    openSpy = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    usePermissionStore.setState({
      permissions: ['raffle:draw', 'raffle:pii', 'users:read'],
      roleLevel: 100,
      isLoaded: true,
    });
    api.live.mockResolvedValue(LIVE);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('показывает только название, число билетов, диапазон и номера', async () => {
    renderLive();
    expect(await screen.findByText('Новогодний розыгрыш')).toBeTruthy();
    expect(screen.getByText('admin.raffles.live.total')).toBeTruthy();
    expect(screen.getByText('admin.raffles.live.range')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(50);
  });

  it('контакты скрыты по умолчанию и закрываются при новом поиске', async () => {
    api.lookup.mockResolvedValueOnce(found(501, 42)).mockResolvedValueOnce(found(502, 43));
    renderLive();
    await screen.findByText('Новогодний розыгрыш');

    await search('42');
    expect(await screen.findByText('CODE-42')).toBeTruthy();
    // Поиск не запрашивает контакты: ПДн в эфирную вкладку не приходят.
    expect(api.contacts).not.toHaveBeenCalled();
    expect(openSpy).not.toHaveBeenCalled();
    expect(screen.getByText('admin.raffles.live.showContacts')).toBeTruthy();
    expect(screen.queryByText('admin.raffles.live.hideContacts')).toBeNull();

    fireEvent.click(screen.getByText('admin.raffles.live.showContacts'));
    expect(openSpy).toHaveBeenCalledWith(
      '/admin/raffles/3/live/contacts/501',
      'raffle-live-contacts',
      expect.any(String),
    );
    expect(screen.getByText('admin.raffles.live.hideContacts')).toBeTruthy();

    posted.length = 0;
    popup.close.mockClear();
    await search('43');
    expect(await screen.findByText('CODE-43')).toBeTruthy();
    expect(popup.close).toHaveBeenCalled();
    expect(posted).toContainEqual({ type: 'hide' });
    expect(screen.getByText('admin.raffles.live.showContacts')).toBeTruthy();
    expect(screen.queryByText('admin.raffles.live.hideContacts')).toBeNull();
  });

  it('«Скрыть контакты» закрывает окно ведущего', async () => {
    api.lookup.mockResolvedValueOnce(found(501, 42));
    renderLive();
    await screen.findByText('Новогодний розыгрыш');
    await search('42');
    await screen.findByText('CODE-42');
    fireEvent.click(screen.getByText('admin.raffles.live.showContacts'));
    posted.length = 0;
    fireEvent.click(screen.getByText('admin.raffles.live.hideContacts'));
    expect(popup.close).toHaveBeenCalled();
    expect(posted).toContainEqual({ type: 'hide' });
  });

  it('один приз на участника: ошибка просит новое число и не фиксирует победителя', async () => {
    api.lookup.mockResolvedValueOnce(found(501, 42));
    api.fixWinner.mockRejectedValueOnce(conflict('owner_already_won'));
    renderLive();
    await screen.findByText('Новогодний розыгрыш');
    await search('42');
    await screen.findByText('CODE-42');

    fireEvent.change(screen.getByLabelText('admin.raffles.live.prize'), { target: { value: '7' } });
    fireEvent.click(screen.getByText('admin.raffles.live.fix'));

    expect(await screen.findByText('admin.raffles.live.fixError.owner_already_won')).toBeTruthy();
    expect(api.fixWinner).toHaveBeenCalledWith(3, 501, 7);
    // Карточка снята — ведущий вводит новое число.
    expect(screen.queryByText('CODE-42')).toBeNull();
    expect(screen.queryByText('admin.raffles.live.fix')).toBeNull();
  });

  it('результат поиска owner_already_won не даёт карточки для фиксации', async () => {
    api.lookup.mockResolvedValueOnce({
      lookup_id: 501,
      input_normalized: '12',
      live_number: 12,
      result: 'owner_already_won',
      card: null,
    });
    renderLive();
    await screen.findByText('Новогодний розыгрыш');
    await search('12');
    expect(await screen.findByText('admin.raffles.live.result.owner_already_won:12')).toBeTruthy();
    expect(screen.queryByText('admin.raffles.live.fix')).toBeNull();
  });

  it('не заморожен — поиск недоступен', async () => {
    api.live.mockResolvedValue({ ...LIVE, status: 'active' });
    renderLive();
    expect(await screen.findByText('admin.raffles.live.notFrozen')).toBeTruthy();
    expect(
      (screen.getByLabelText('admin.raffles.live.inputLabel') as HTMLInputElement).disabled,
    ).toBe(true);
  });

  it('без права raffle:pii кнопок контактов и профиля нет', async () => {
    usePermissionStore.setState({ permissions: ['raffle:draw'], roleLevel: 10, isLoaded: true });
    api.lookup.mockResolvedValueOnce(found(501, 42));
    renderLive();
    await screen.findByText('Новогодний розыгрыш');
    await search('42');
    await screen.findByText('CODE-42');
    await waitFor(() => expect(screen.getByText('admin.raffles.live.fix')).toBeTruthy());
    expect(screen.queryByText('admin.raffles.live.showContacts')).toBeNull();
    expect(screen.queryByText('admin.raffles.live.openProfile')).toBeNull();
  });
});
