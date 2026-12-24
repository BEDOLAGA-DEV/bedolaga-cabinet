import { afterEach, describe, expect, it, vi } from 'vitest';
import { landingApi } from './landings';
import apiClient from './client';

vi.mock('./client', () => ({
  default: {
    get: vi.fn(async () => ({ data: [] })),
    post: vi.fn(async () => ({ data: {} })),
  },
}));
afterEach(() => vi.clearAllMocks());

describe('owner landing purchase routes', () => {
  it('asks for the tariff choice on the first activation', async () => {
    await landingApi.activateMyPurchase('tok/en');
    expect(apiClient.post).toHaveBeenCalledWith('/cabinet/landing/purchase/tok%2Fen/activate', {
      ask_tariff_choice: true,
    });
  });

  it('repeats the activation with the chosen subscription or a copy', async () => {
    await landingApi.activateMyPurchase('tok', { target_subscription_id: 5 });
    expect(apiClient.post).toHaveBeenLastCalledWith('/cabinet/landing/purchase/tok/activate', {
      ask_tariff_choice: true,
      target_subscription_id: 5,
    });
    await landingApi.activateMyPurchase('tok', { as_copy: true });
    expect(apiClient.post).toHaveBeenLastCalledWith('/cabinet/landing/purchase/tok/activate', {
      ask_tariff_choice: true,
      as_copy: true,
    });
  });

  it('lists pending purchases of the signed-in owner', async () => {
    await landingApi.getMyPendingPurchases();
    expect(apiClient.get).toHaveBeenCalledWith('/cabinet/landing/purchases/pending');
  });
});
