import { beforeEach, describe, expect, it, vi } from 'vitest';
import apiClient from './client';
import { adminLegalPagesApi } from './adminLegalPages';

vi.mock('./client', () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: { items: [] } }),
    put: vi.fn().mockResolvedValue({ data: { items: [] } }),
  },
}));

const client = apiClient as unknown as Record<'get' | 'put', ReturnType<typeof vi.fn>>;

describe('согласие на ПДн для розыгрышей — юридическая страница', () => {
  beforeEach(() => vi.clearAllMocks());

  it('читает и сохраняет тексты по языкам без режима показа', async () => {
    await adminLegalPagesApi.getRafflePdConsent();
    expect(client.get).toHaveBeenLastCalledWith('/cabinet/admin/legal-pages/raffle-pd-consent');
    const items = [{ language: 'ru', content: '<p>Согласие</p>', is_enabled: true }];
    await adminLegalPagesApi.updateRafflePdConsent({ items });
    expect(client.put).toHaveBeenLastCalledWith('/cabinet/admin/legal-pages/raffle-pd-consent', {
      items,
    });
  });
});
