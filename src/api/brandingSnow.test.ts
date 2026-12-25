import { beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }));
vi.mock('./client', () => ({ default: client, apiClient: client }));

import { brandingApi } from './branding';

beforeEach(() => {
  client.get.mockReset();
  client.patch.mockReset();
});

describe('brandingApi: снег', () => {
  it('читает публичную настройку', async () => {
    client.get.mockResolvedValue({ data: { enabled: true } });
    await expect(brandingApi.getSnowEnabled()).resolves.toEqual({ enabled: true });
    expect(client.get).toHaveBeenCalledWith('/cabinet/branding/snow');
  });

  it('старый бот без настройки — снег выключен', async () => {
    client.get.mockRejectedValue(new Error('404'));
    await expect(brandingApi.getSnowEnabled()).resolves.toEqual({ enabled: false });
  });

  it('сохраняет значение и отдаёт ответ сервера; ошибка не глотается', async () => {
    client.patch.mockResolvedValueOnce({ data: { enabled: true } });
    await expect(brandingApi.updateSnowEnabled(true)).resolves.toEqual({ enabled: true });
    expect(client.patch).toHaveBeenCalledWith('/cabinet/branding/snow', { enabled: true });

    client.patch.mockRejectedValueOnce(new Error('403'));
    await expect(brandingApi.updateSnowEnabled(true)).rejects.toThrow('403');
  });
});
