// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

type Handler = (m: { type: string; [k: string]: unknown }) => void;
let onMessage: Handler | undefined;
const invalidateQueries = vi.fn();
const showToast = vi.fn();
const refreshUser = vi.fn();

vi.mock('../hooks/useWebSocket', () => ({
  useWebSocket: (opts: { onMessage?: Handler }) => {
    onMessage = opts.onMessage;
    return { isConnected: true };
  },
}));
vi.mock('react-router', () => ({ useNavigate: () => vi.fn() }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: unknown) =>
      typeof opts === 'string' ? opts : `${key}|${JSON.stringify(opts ?? {})}`,
  }),
}));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries }) }));
vi.mock('./Toast', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../store/auth', () => ({
  useAuthStore: (sel: (s: { refreshUser: () => void }) => unknown) => sel({ refreshUser }),
}));
vi.mock('../hooks/useCurrency', () => ({
  useCurrency: () => ({ formatAmount: String, currencySymbol: '₽' }),
}));
vi.mock('../store/successNotification', () => ({
  useSuccessNotification: (sel: (s: { show: () => void }) => unknown) => sel({ show: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  invalidateQueries.mockClear();
  showToast.mockClear();
  refreshUser.mockClear();
});

async function send(message: { type: string; [k: string]: unknown }) {
  const { default: WebSocketNotifications } = await import('./WebSocketNotifications');
  render(<WebSocketNotifications />);
  invalidateQueries.mockClear();
  showToast.mockClear();
  onMessage?.(message);
}

const invalidatedKeys = () =>
  invalidateQueries.mock.calls.map(([arg]) => arg.queryKey).filter(Boolean);

const invalidatesSubscription = () =>
  invalidateQueries.mock.calls.some(
    ([arg]) =>
      typeof arg.predicate === 'function' && arg.predicate({ queryKey: ['subscription', 7] }),
  );

describe('WebSocketNotifications recurring events', () => {
  it('payhot_recurring.updated shows a success toast and refreshes data', async () => {
    await send({ type: 'payhot_recurring.updated', subscription_id: 7, status: 'ACTIVE' });

    expect(invalidatedKeys()).toContainEqual(['payhot-recurring']);
    expect(invalidatesSubscription()).toBe(true);
    expect(showToast).toHaveBeenCalledTimes(1);
    const toast = showToast.mock.calls[0][0];
    expect(toast.type).toBe('success');
    expect(toast.title).toContain('wsNotifications.payhotRecurring.chargedTitle');
    expect(toast.message).toContain('wsNotifications.payhotRecurring.chargedMessage');
  });

  it('payhot_recurring.updated shows the amount when the payload has it', async () => {
    await send({
      type: 'payhot_recurring.updated',
      subscription_id: 7,
      status: 'ACTIVE',
      amount_kopeks: 19900,
    });

    const toast = showToast.mock.calls[0][0];
    expect(toast.message).toContain('wsNotifications.payhotRecurring.chargedAmountMessage');
    expect(toast.message).toContain('"amount":"199"');
  });

  it.each(['REVIEW', 'FAILED'])(
    'payhot_recurring.updated with agreement status %s refreshes data without a toast',
    async (status) => {
      await send({ type: 'payhot_recurring.updated', subscription_id: 7, status });

      expect(invalidatedKeys()).toContainEqual(['payhot-recurring']);
      expect(showToast).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['cashera', 'cashera-recurring'],
    ['lava', 'lava-recurring'],
  ])(
    '%s_recurring.failed on a cancelled agreement refreshes data without a toast',
    async (prefix, key) => {
      await send({
        type: `${prefix}_recurring.failed`,
        subscription_id: 7,
        status: 'CANCELLED',
        amount_kopeks: 19900,
      });

      expect(invalidatedKeys()).toContainEqual([key, 7]);
      expect(invalidatesSubscription()).toBe(true);
      expect(showToast).not.toHaveBeenCalled();
    },
  );

  const kinds = ['activated', 'confirmed', 'failed', 'past_due', 'cancelled'] as const;

  it.each([
    ...kinds.map((k) => ['cashera', 'Cashera', 'cashera-recurring', k] as const),
    ...kinds.map((k) => ['lava', 'Lava', 'lava-recurring', k] as const),
  ])('%s_recurring.%s shows a toast and refreshes data', async (prefix, name, key, kind) => {
    await send({
      type: `${prefix}_recurring.${kind}`,
      subscription_id: 7,
      status: 'ACTIVE',
      amount_kopeks: 19900,
      amount_rubles: 199,
    });

    expect(invalidatedKeys()).toContainEqual([key, 7]);
    expect(invalidatesSubscription()).toBe(true);
    expect(showToast).toHaveBeenCalledTimes(1);
    const toast = showToast.mock.calls[0][0];
    const toastKey = kind === 'past_due' ? 'pastDue' : kind;
    expect(toast.title).toContain(`wsNotifications.providerRecurring.${toastKey}Title`);
    expect(toast.title).toContain(`"provider":"${name}"`);
    expect(toast.type).toBe(
      kind === 'failed'
        ? 'error'
        : kind === 'past_due' || kind === 'cancelled'
          ? 'warning'
          : 'success',
    );
  });

  it('confirmed charge shows the amount', async () => {
    await send({ type: 'lava_recurring.confirmed', subscription_id: 7, amount_rubles: 199 });

    expect(showToast.mock.calls[0][0].message).toContain('"amount":"199"');
  });
});
