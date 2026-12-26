// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LegalExternalLinkCard, isValidLegalUrl } from './LegalExternalLinkCard';
import { legalLinksApi } from '../../api/legalLinks';

vi.mock('../../api/legalLinks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/legalLinks')>()),
  legalLinksApi: { getAdmin: vi.fn(), update: vi.fn(), getPublic: vi.fn() },
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, fallback?: string) => fallback ?? key }),
}));
vi.mock('../../platform/hooks/useHaptic', () => ({
  useHapticFeedback: () => ({ success: vi.fn(), error: vi.fn() }),
}));

const URL_OFFER = 'https://berlin-connection.ru/docs/#agreement';
const empty = { enabled: false, url: '' };

function mount() {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      <LegalExternalLinkCard doc="public_offer" />
    </QueryClientProvider>,
  );
}

const input = () => screen.getByLabelText('Адрес документа') as HTMLInputElement;
const toggle = () => screen.getByRole('switch', { name: 'Открывать по ссылке' });
const saveButton = () => screen.getByRole('button', { name: 'admin.legalPages.save' });

beforeEach(() => {
  vi.mocked(legalLinksApi.getAdmin).mockResolvedValue({
    public_offer: { enabled: true, url: URL_OFFER },
    privacy_policy: empty,
    recurrent_payments: empty,
    rules: empty,
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('isValidLegalUrl', () => {
  it('accepts only http(s) with a host', () => {
    expect(isValidLegalUrl(URL_OFFER)).toBe(true);
    expect(isValidLegalUrl('  http://e.com  ')).toBe(true);
    expect(isValidLegalUrl('e.com')).toBe(false);
    expect(isValidLegalUrl('javascript:alert(1)')).toBe(false);
    expect(isValidLegalUrl('')).toBe(false);
  });
});

describe('LegalExternalLinkCard', () => {
  it('shows the saved link and keeps Save disabled until something changes', async () => {
    mount();
    await waitFor(() => expect(input().value).toBe(URL_OFFER));
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    expect(saveButton()).toHaveProperty('disabled', true);
  });

  it('refuses to enable without an address and rejects a non-http address', async () => {
    vi.mocked(legalLinksApi.getAdmin).mockResolvedValue({
      public_offer: empty,
      privacy_policy: empty,
      recurrent_payments: empty,
      rules: empty,
    });
    mount();
    await waitFor(() => expect(toggle()).toHaveProperty('disabled', false));

    fireEvent.click(toggle());
    expect(screen.getByText('Чтобы включить ссылку, укажите адрес')).toBeTruthy();
    expect(saveButton()).toHaveProperty('disabled', true);

    fireEvent.change(input(), { target: { value: 'berlin-connection.ru' } });
    expect(screen.getByText('Ссылка должна начинаться с http:// или https://')).toBeTruthy();
    expect(saveButton()).toHaveProperty('disabled', true);
    expect(legalLinksApi.update).not.toHaveBeenCalled();
  });

  it('saves a trimmed address and reports success', async () => {
    vi.mocked(legalLinksApi.getAdmin).mockResolvedValue({
      public_offer: empty,
      privacy_policy: empty,
      recurrent_payments: empty,
      rules: empty,
    });
    vi.mocked(legalLinksApi.update).mockResolvedValue({ enabled: true, url: URL_OFFER });
    mount();
    await waitFor(() => expect(toggle()).toHaveProperty('disabled', false));

    fireEvent.click(toggle());
    fireEvent.change(input(), { target: { value: `  ${URL_OFFER}  ` } });
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(legalLinksApi.update).toHaveBeenCalledWith('public_offer', {
        enabled: true,
        url: URL_OFFER,
      }),
    );
    expect(await screen.findByRole('status')).toHaveProperty('textContent', 'Сохранено');
    expect(saveButton()).toHaveProperty('disabled', true);
    expect(input().value).toBe(URL_OFFER);
  });

  it('can switch the link off and keep the address', async () => {
    vi.mocked(legalLinksApi.update).mockResolvedValue({ enabled: false, url: URL_OFFER });
    mount();
    await waitFor(() => expect(input().value).toBe(URL_OFFER));

    fireEvent.click(toggle());
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(legalLinksApi.update).toHaveBeenCalledWith('public_offer', {
        enabled: false,
        url: URL_OFFER,
      }),
    );
  });

  it('shows the server error text', async () => {
    vi.mocked(legalLinksApi.update).mockRejectedValue({
      response: { data: { detail: 'Ссылка должна начинаться с http:// или https://' } },
    });
    mount();
    await waitFor(() => expect(input().value).toBe(URL_OFFER));

    fireEvent.change(input(), { target: { value: 'https://e.com/new' } });
    fireEvent.click(saveButton());

    expect(await screen.findByText('Ссылка должна начинаться с http:// или https://')).toBeTruthy();
  });

  it('blocks the form when the settings fail to load', async () => {
    vi.mocked(legalLinksApi.getAdmin).mockRejectedValue(new Error('500'));
    mount();
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Не удалось загрузить настройки ссылки. Обновите страницу.',
    );
    expect(screen.queryByRole('button', { name: 'admin.legalPages.save' })).toBeNull();
  });
});
