// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdminLegalPages from './AdminLegalPages';

const doc = { display_mode: 'both', display_mode_env_locked: false, items: [] };
vi.mock('../api/adminLegalPages', () => ({
  adminLegalPagesApi: {
    getPrivacyPolicy: vi.fn(async () => doc),
    getPublicOffer: vi.fn(async () => doc),
    getRecurrentPayments: vi.fn(async () => doc),
    getRules: vi.fn(async () => doc),
    getFaq: vi.fn(async () => ({ settings: [], pages: [] })),
  },
}));
vi.mock('../api/legalLinks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/legalLinks')>()),
  legalLinksApi: {
    getAdmin: vi.fn(async () => ({
      public_offer: { enabled: true, url: 'https://e.com/offer' },
      privacy_policy: { enabled: false, url: '' },
      recurrent_payments: { enabled: true, url: 'https://e.com/recurrent' },
      rules: { enabled: false, url: '' },
    })),
    update: vi.fn(),
    getPublic: vi.fn(),
  },
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: unknown) => (typeof fallback === 'string' ? fallback : key),
    i18n: { language: 'ru' },
  }),
}));
vi.mock('../platform/hooks/useHaptic', () => ({
  useHapticFeedback: () => ({ success: vi.fn(), error: vi.fn(), buttonPress: vi.fn() }),
}));
vi.mock('../components/admin', () => ({ AdminBackButton: () => null }));
vi.mock('../platform/hooks/useNativeDialog', () => ({
  useDestructiveConfirm: () => async () => true,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const linkInputs = () => screen.queryAllByLabelText('Адрес документа') as HTMLInputElement[];

describe('AdminLegalPages external link card', () => {
  it('shows exactly one link card that follows the active tab', async () => {
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <AdminLegalPages />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(linkInputs()).toHaveLength(1));
    expect(linkInputs()[0].value).toBe('');

    for (const [tab, url] of [
      ['admin.legalPages.tabs.offer', 'https://e.com/offer'],
      ['admin.legalPages.tabs.recurrent', 'https://e.com/recurrent'],
      ['admin.legalPages.tabs.privacy', ''],
      ['admin.legalPages.tabs.recurrent', 'https://e.com/recurrent'],
    ] as const) {
      fireEvent.click(screen.getByRole('button', { name: tab }));
      await waitFor(() => expect(linkInputs().map((input) => input.value)).toEqual([url]));
    }

    fireEvent.click(screen.getByRole('button', { name: 'admin.legalPages.tabs.faq' }));
    await waitFor(() => expect(linkInputs()).toHaveLength(0));
  });
});
