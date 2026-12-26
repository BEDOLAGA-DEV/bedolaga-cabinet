// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, AxiosHeaders } from 'axios';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const activateMyPurchase = vi.hoisted(() => vi.fn());
vi.mock('../api/landings', () => ({ landingApi: { activateMyPurchase } }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

const { useOwnerPurchaseActivation } = await import('./useOwnerPurchaseActivation');

function axiosError(status: number, detail: unknown): AxiosError {
  const headers = new AxiosHeaders();
  const config = { headers, url: '/cabinet/landing/purchase/tok/activate' };
  return new AxiosError(
    'Request failed',
    'ERR_BAD_REQUEST',
    config,
    {},
    {
      status,
      statusText: '',
      headers,
      config,
      data: { detail },
    },
  );
}

const choiceRequired = () =>
  axiosError(409, {
    code: 'tariff_choice_required',
    message: 'Tariff is already active',
    subscriptions: [{ id: 11, end_date: '2027-03-01T00:00:00+00:00' }],
  });

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  const onActivated = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useOwnerPurchaseActivation(onActivated), { wrapper });
  return { hook, onActivated, invalidate };
}

beforeEach(() => activateMyPurchase.mockReset());

describe('useOwnerPurchaseActivation', () => {
  it('activates and refreshes the subscription caches', async () => {
    const result = { status: 'delivered', subscription_url: 'https://sub' };
    activateMyPurchase.mockResolvedValueOnce(result);
    const { hook, onActivated, invalidate } = setup();
    await act(() => hook.result.current.activate('tok'));
    expect(activateMyPurchase).toHaveBeenCalledWith('tok', undefined);
    expect(onActivated).toHaveBeenCalledWith(result);
    expect(hook.result.current.error).toBeNull();
    expect(hook.result.current.choice).toBeNull();
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey?.[0]);
    expect(keys).toEqual(
      expect.arrayContaining(['landing-pending-purchases', 'subscriptions-list', 'subscription']),
    );
  });

  it('turns 409 tariff_choice_required into a choice and repeats with the answer', async () => {
    activateMyPurchase.mockRejectedValueOnce(choiceRequired());
    const { hook, onActivated } = setup();
    await act(() => hook.result.current.activate('tok'));
    expect(hook.result.current.choice).toEqual([{ id: 11, end_date: '2027-03-01T00:00:00+00:00' }]);
    expect(hook.result.current.error).toBeNull();
    expect(onActivated).not.toHaveBeenCalled();

    activateMyPurchase.mockResolvedValueOnce({ status: 'delivered' });
    await act(() => hook.result.current.activate('tok', { target_subscription_id: 11 }));
    expect(activateMyPurchase).toHaveBeenLastCalledWith('tok', { target_subscription_id: 11 });
    expect(hook.result.current.choice).toBeNull();
    expect(onActivated).toHaveBeenCalledTimes(1);
  });

  it('drops the choice and shows the error when the answer is refused', async () => {
    activateMyPurchase.mockRejectedValueOnce(choiceRequired());
    const { hook, onActivated } = setup();
    await act(() => hook.result.current.activate('tok'));
    activateMyPurchase.mockRejectedValueOnce(
      axiosError(409, 'Selected subscription is unavailable'),
    );
    await act(() => hook.result.current.activate('tok', { as_copy: true }));
    expect(hook.result.current.choice).toBeNull();
    expect(hook.result.current.error).toBe('apiErrors.service058');
    expect(onActivated).not.toHaveBeenCalled();
  });

  it('localizes known backend errors', async () => {
    activateMyPurchase.mockRejectedValueOnce(axiosError(400, 'Purchase is not pending activation'));
    const { hook } = setup();
    await act(() => hook.result.current.activate('tok'));
    expect(hook.result.current.error).toBe('apiErrors.service025');
  });

  it('ignores a second press while a request is running', async () => {
    let resolve: (value: unknown) => void = () => {};
    activateMyPurchase.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const { hook } = setup();
    let first: Promise<void> | undefined;
    act(() => {
      first = hook.result.current.activate('tok');
    });
    expect(hook.result.current.busy).toBe(true);
    await act(() => hook.result.current.activate('tok'));
    expect(activateMyPurchase).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolve({ status: 'delivered' });
      await first;
    });
    expect(hook.result.current.busy).toBe(false);
  });
});
