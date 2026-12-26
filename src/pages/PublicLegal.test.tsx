// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PublicLegal from './PublicLegal';
import { infoApi } from '../api/info';
import { DEFAULT_LEGAL_URLS, legalHref, refreshLegalLinks } from '../api/legalLinks';
import apiClient from '../api/client';

vi.mock('../api/info', () => ({
  infoApi: { getPublicOffer: vi.fn(), getPrivacyPolicy: vi.fn(), getRecurrentPayments: vi.fn() },
}));
// useLegalLinks живёт в том же модуле, что и legalLinksApi, поэтому подменяем HTTP-клиент.
vi.mock('../api/client', () => ({ default: { get: vi.fn() } }));
function linksResponse(links: Record<string, string | null> | Error) {
  vi.mocked(apiClient.get).mockImplementation((url: string) =>
    url === '/cabinet/info/legal-links'
      ? links instanceof Error
        ? Promise.reject(links)
        : Promise.resolve({ data: links })
      : Promise.reject(new Error(`unexpected ${url}`)),
  );
}
vi.mock('../components/LanguageSwitcher', () => ({ default: () => null }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback ?? key,
    i18n: { language: 'ru' },
  }),
}));

const replace = vi.fn();

function mount(doc: 'offer' | 'privacy' | 'recurrent') {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <PublicLegal doc={doc} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(async () => {
  await refreshLegalLinks();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...window.location, replace },
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('PublicLegal', () => {
  it('redirects to the external link and does not load the stored text', async () => {
    linksResponse({
      public_offer: 'https://berlin-connection.ru/docs/#agreement',
      privacy_policy: null,
    });
    mount('offer');

    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith('https://berlin-connection.ru/docs/#agreement'),
    );
    expect(infoApi.getPublicOffer).not.toHaveBeenCalled();
  });

  it('shows the stored text when the link is off', async () => {
    linksResponse({ privacy_policy: null });
    vi.mocked(infoApi.getPrivacyPolicy).mockResolvedValue({
      content: '<p>Текст политики</p>',
      updated_at: null,
    } as Awaited<ReturnType<typeof infoApi.getPrivacyPolicy>>);
    mount('privacy');

    expect(await screen.findByText('Текст политики')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it('falls back to the stored text when the links request fails', async () => {
    linksResponse(new Error('offline'));
    vi.mocked(infoApi.getRecurrentPayments).mockResolvedValue({
      content: '<p>Условия автоплатежей</p>',
      updated_at: null,
    } as Awaited<ReturnType<typeof infoApi.getRecurrentPayments>>);
    mount('recurrent');

    expect(await screen.findByText('Условия автоплатежей', {}, { timeout: 4000 })).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });
});

describe('legalHref', () => {
  it('prefers the admin link and falls back to the site', () => {
    expect(legalHref({ public_offer: 'https://e.com/offer' }, 'public_offer')).toBe(
      'https://e.com/offer',
    );
    expect(legalHref({ public_offer: null }, 'public_offer')).toBe(DEFAULT_LEGAL_URLS.public_offer);
    expect(legalHref({}, 'recurrent_payments')).toBe(
      'https://berlin-connection.ru/docs/#recurrent',
    );
    expect(legalHref({}, 'rules')).toBeNull();
  });
});
