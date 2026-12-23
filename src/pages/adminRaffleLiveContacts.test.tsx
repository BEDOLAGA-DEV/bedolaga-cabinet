// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePermissionStore } from '@/store/permissions';

const { api } = vi.hoisted(() => ({ api: { contacts: vi.fn(), profileLink: vi.fn() } }));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/api/raffles', () => ({ adminRafflesApi: api }));

import AdminRaffleLiveContacts from './AdminRaffleLiveContacts';

const channels: FakeChannel[] = [];
class FakeChannel {
  onmessage: ((e: MessageEvent) => void) | null = null;
  constructor(public name: string) {
    channels.push(this);
  }
  postMessage() {}
  close() {}
}

function renderWindow() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/raffles/3/live/contacts/501']}>
        <Routes>
          <Route
            path="/admin/raffles/:id/live/contacts/:lookupId"
            element={<AdminRaffleLiveContacts />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('окно контактов ведущего', () => {
  beforeEach(() => {
    channels.length = 0;
    vi.stubGlobal('BroadcastChannel', FakeChannel);
    vi.spyOn(window, 'close').mockImplementation(() => {});
    usePermissionStore.setState({
      permissions: ['raffle:draw', 'raffle:pii'],
      roleLevel: 100,
      isLoaded: true,
    });
    api.contacts.mockResolvedValue({
      lookup_id: 501,
      live_number: 42,
      has_profile: true,
      profile: {
        last_name: 'Иванов',
        first_name: 'Иван',
        middle_name: null,
        phone: '+79991234567',
        telegram_username: 'ivan',
        whatsapp: null,
        preferred_contact: 'telegram',
        pd_consent_at: null,
      },
      preferred_contact: 'telegram',
      contact_links: { telegram: 'https://t.me/ivan', whatsapp: null, phone: 'tel:+79991234567' },
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('показывает контакты и ссылки «Связаться» для последнего поиска', async () => {
    renderWindow();
    expect(await screen.findByText('Иванов')).toBeTruthy();
    expect(api.contacts).toHaveBeenCalledWith(3, 501);
    const hrefs = [...document.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['https://t.me/ivan', 'tel:+79991234567']);
    // Без users:read кнопки профиля нет.
    expect(screen.queryByText('admin.raffles.live.openProfile')).toBeNull();
  });

  it('новый поиск в эфирной вкладке скрывает контакты и закрывает окно', async () => {
    renderWindow();
    await screen.findByText('Иванов');
    act(() => {
      for (const c of channels) c.onmessage?.({ data: { type: 'hide' } } as MessageEvent);
    });
    expect(screen.queryByText('Иванов')).toBeNull();
    expect(screen.getByText('admin.raffles.live.contactsHidden')).toBeTruthy();
    expect(window.close).toHaveBeenCalled();
  });

  it('«Скрыть контакты» убирает данные', async () => {
    renderWindow();
    await screen.findByText('Иванов');
    fireEvent.click(screen.getByText('admin.raffles.live.hideContacts'));
    expect(screen.queryByText('Иванов')).toBeNull();
    expect(window.close).toHaveBeenCalled();
  });
});
