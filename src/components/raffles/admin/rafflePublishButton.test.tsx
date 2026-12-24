// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformProvider } from '@/platform/PlatformProvider';

const { api } = vi.hoisted(() => ({ api: { publish: vi.fn(), transition: vi.fn() } }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && 'count' in opts ? `${key}:${opts.count}` : key,
    i18n: { language: 'ru' },
  }),
  Trans: ({ i18nKey }: { i18nKey: string }) => i18nKey,
}));
vi.mock('@/api/raffles', () => ({ adminRafflesApi: api }));

import { RaffleAdminNotices } from './RaffleAdminNotices';
import { RafflePublishButton } from './RafflePublishButton';

const catchUpError = {
  isAxiosError: true,
  response: {
    status: 409,
    data: {
      detail: {
        code: 'catch_up_choice_required',
        missed_payments: 3,
        paused_from: '2026-12-20T10:00:00+00:00',
        paused_until: '2026-12-24T09:00:00+00:00',
      },
    },
  },
};

function renderButton(published = false) {
  const onDone = vi.fn();
  const onError = vi.fn();
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <PlatformProvider>
      <QueryClientProvider client={client}>
        <RafflePublishButton
          raffle={{ id: 3, is_published: published }}
          onDone={onDone}
          onError={onError}
        />
      </QueryClientProvider>
    </PlatformProvider>,
  );
  return { onDone, onError };
}

describe('публикация розыгрыша и выбор догонки', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('без пропущенных платежей публикует с первого запроса, без тела', async () => {
    api.publish.mockResolvedValue({ id: 3, is_published: true });
    const { onDone } = renderButton();
    fireEvent.click(screen.getByText('admin.raffles.actions.publish'));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ id: 3, is_published: true }));
    expect(api.publish).toHaveBeenCalledTimes(1);
    expect(api.publish).toHaveBeenCalledWith(3, undefined);
    expect(screen.queryByText('admin.raffles.catchUp.title')).toBeNull();
  });

  it('409 catch_up_choice_required открывает диалог, «Начислить» повторяет с true', async () => {
    api.publish.mockRejectedValueOnce(catchUpError).mockResolvedValueOnce({ id: 3 });
    const { onDone, onError } = renderButton();
    fireEvent.click(screen.getByText('admin.raffles.actions.publish'));
    expect(await screen.findByText('admin.raffles.catchUp.title')).toBeTruthy();
    expect(screen.getByText('admin.raffles.catchUp.question:3')).toBeTruthy();
    expect(screen.getByText('admin.raffles.catchUp.window')).toBeTruthy();
    expect(onError).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('admin.raffles.catchUp.yes'));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ id: 3 }));
    expect(api.publish).toHaveBeenLastCalledWith(3, true);
    await waitFor(() => expect(screen.queryByText('admin.raffles.catchUp.title')).toBeNull());
  });

  it('«Не начислять» повторяет с false, «Отмена» не шлёт запрос', async () => {
    api.publish.mockRejectedValueOnce(catchUpError).mockResolvedValueOnce({ id: 3 });
    const { onDone } = renderButton();
    fireEvent.click(screen.getByText('admin.raffles.actions.publish'));
    fireEvent.click(await screen.findByText('admin.raffles.catchUp.no'));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(api.publish).toHaveBeenLastCalledWith(3, false);

    cleanup();
    vi.clearAllMocks();
    api.publish.mockRejectedValueOnce(catchUpError);
    renderButton();
    fireEvent.click(screen.getByText('admin.raffles.actions.publish'));
    fireEvent.click(await screen.findByText('common.cancel'));
    await waitFor(() => expect(screen.queryByText('admin.raffles.catchUp.title')).toBeNull());
    expect(api.publish).toHaveBeenCalledTimes(1);
  });

  it('другие ошибки (нет ключа шифрования) уходят наверх без диалога', async () => {
    const err = {
      isAxiosError: true,
      response: { status: 409, data: { detail: { code: 'pii_encryption_key_missing' } } },
    };
    api.publish.mockRejectedValue(err);
    const { onError } = renderButton();
    fireEvent.click(screen.getByText('admin.raffles.actions.publish'));
    await waitFor(() => expect(onError).toHaveBeenCalledWith(err));
    expect(screen.queryByText('admin.raffles.catchUp.title')).toBeNull();
  });

  it('опубликованный розыгрыш снимается через unpublish', async () => {
    api.transition.mockResolvedValue({ id: 3, is_published: false });
    const { onDone } = renderButton(true);
    fireEvent.click(screen.getByText('admin.raffles.actions.unpublish'));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(api.transition).toHaveBeenCalledWith(3, 'unpublish');
    expect(api.publish).not.toHaveBeenCalled();
  });
});

describe('предупреждения карточки розыгрыша', () => {
  afterEach(cleanup);

  const base = {
    pii_encryption_ready: true,
    profile_mode: 'before_draw' as const,
    missed_while_unpublished: null,
    accrual_gaps: [],
  };

  it('ничего не рисует, когда всё в порядке', () => {
    const { container } = render(<RaffleAdminNotices raffle={base} />);
    expect(container.innerHTML).toBe('');
  });

  it('нет ключа шифрования, пропущенные платежи и окна без начисления', () => {
    render(
      <RaffleAdminNotices
        raffle={{
          ...base,
          pii_encryption_ready: false,
          missed_while_unpublished: 2,
          accrual_gaps: [{ starts_at: '2026-12-20T10:00:00Z', ends_at: '2026-12-21T10:00:00Z' }],
        }}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('RAFFLE_PII_ENCRYPTION_KEY');
    expect(screen.getByText('admin.raffles.notices.piiKeyProfile')).toBeTruthy();
    expect(screen.getByText('admin.raffles.notices.missedWhileUnpublished:2')).toBeTruthy();
    expect(screen.getByText('admin.raffles.notices.accrualGaps')).toBeTruthy();
  });
});
