// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformProvider } from '@/platform/PlatformProvider';

const { api } = vi.hoisted(() => ({
  api: { getProfile: vi.fn(), saveProfile: vi.fn(), deleteProfile: vi.fn(), acceptRules: vi.fn() },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'ru' } }),
}));
vi.mock('@/api/raffles', async (orig) => ({
  ...(await orig<typeof import('@/api/raffles')>()),
  rafflesApi: api,
}));

import { RaffleProfileForm } from './RaffleProfileForm';

const profile = (over: Record<string, unknown> = {}) => ({
  fields_config: { last_name: { enabled: true, required: false } },
  contact_channels: [],
  values: { last_name: 'Иванов' },
  exists: true,
  pd_consent_at: '2026-12-01T00:00:00Z',
  pd_consent_text: '<p>Согласие со страницы</p>',
  storage_available: true,
  raffles_rules: [
    { raffle_id: 3, title: 'R', accepted_at: null, pd_consent_text: '<p>Старое</p>' },
  ],
  ...over,
});

function renderForm() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <PlatformProvider>
      <QueryClientProvider client={client}>
        <RaffleProfileForm />
      </QueryClientProvider>
    </PlatformProvider>,
  );
}

describe('анкета участника: согласие и хранилище', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('текст согласия — верхнее поле pd_consent_text', async () => {
    api.getProfile.mockResolvedValue(profile());
    renderForm();
    expect(await screen.findByText('Согласие со страницы')).toBeTruthy();
    expect(screen.queryByText('Старое')).toBeNull();
  });

  it('нет текста — запасной текст кабинета', async () => {
    api.getProfile.mockResolvedValue(
      profile({
        pd_consent_text: null,
        raffles_rules: [{ raffle_id: 3, title: 'R', accepted_at: null, pd_consent_text: null }],
      }),
    );
    renderForm();
    expect(await screen.findByText('raffle.profile.consentDefault')).toBeTruthy();
  });

  it('storage_available: false — пометка и сохранение недоступно', async () => {
    api.getProfile.mockResolvedValue(profile({ storage_available: false }));
    renderForm();
    expect(await screen.findByText('raffle.profile.storageUnavailable')).toBeTruthy();
    const save = screen.getByText('raffle.profile.save') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
  });

  it('503 profile_storage_unavailable — понятное сообщение', async () => {
    api.getProfile.mockResolvedValue(profile());
    api.saveProfile.mockRejectedValue({
      isAxiosError: true,
      response: { status: 503, data: { detail: { code: 'profile_storage_unavailable' } } },
    });
    renderForm();
    fireEvent.click(await screen.findByText('raffle.profile.save'));
    await waitFor(() =>
      expect(screen.getByText('raffle.errors.profile_storage_unavailable')).toBeTruthy(),
    );
  });
});
