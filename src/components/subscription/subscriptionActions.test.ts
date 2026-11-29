import { describe, expect, it } from 'vitest';
import type { Subscription } from '@/types';
import { subscriptionActions } from './subscriptionActions';

function sub(over: Partial<Subscription> = {}): Subscription {
  return {
    id: 7,
    status: 'active',
    is_trial: false,
    days_left: 20,
    is_active: true,
    is_expired: false,
    is_limited: false,
    tariff_id: 3,
    tariff_name: 'Стандарт',
    ...over,
  } as Subscription;
}

const classic = { isMultiTariff: false, isTariffsMode: false };
const tariffs = { isMultiTariff: false, isTariffsMode: true };

describe('subscriptionActions', () => {
  it('tariffs mode: renew the period and switch tariff side by side', () => {
    expect(subscriptionActions(sub(), tariffs)).toEqual({
      renew: { label: 'subscription.extend', to: '/subscriptions/7/renew' },
      switchTariff: { label: 'subscription.switchTariff.title', to: expect.stringContaining('7') },
    });
  });

  it('tariffs mode, daily tariff: no renew button — it renews by itself', () => {
    const a = subscriptionActions(sub({ is_daily: true }), tariffs);
    expect(a.renew).toBeNull();
    expect(a.switchTariff).not.toBeNull();
  });

  it('multi-tariff daily, still running: nothing to press', () => {
    expect(
      subscriptionActions(sub({ is_daily: true, tariff_id: null as unknown as number }), {
        isMultiTariff: true,
        isTariffsMode: false,
      }),
    ).toEqual({ renew: null, switchTariff: null });
  });

  it('trial: upgrade leads to purchase', () => {
    expect(subscriptionActions(sub({ is_trial: true }), classic).renew).toEqual({
      label: 'subscription.trialUpgrade.title',
      to: '/subscription/purchase',
    });
  });

  it('expired classic: get a subscription', () => {
    expect(
      subscriptionActions(sub({ is_active: false, is_expired: true }), classic).renew?.label,
    ).toBe('subscription.getSubscription');
  });

  it('active classic: extend on the purchase page', () => {
    expect(subscriptionActions(sub(), classic).renew).toEqual({
      label: 'subscription.extend',
      to: '/subscription/purchase',
    });
  });
});
