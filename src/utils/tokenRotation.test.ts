// @vitest-environment jsdom
import { AxiosError, type AxiosResponse } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cloud = vi.hoisted(() => ({ set: vi.fn(async () => {}) }));
vi.mock('@telegram-apps/sdk-react', () => ({
  getCloudStorageItem: vi.fn(async () => ''),
  setCloudStorageItem: cloud.set,
  deleteCloudStorageItem: vi.fn(async () => {}),
}));
vi.mock('../hooks/useTelegramSDK', () => ({ isInTelegramWebApp: () => true }));
vi.mock('../api/health', () => ({
  isBackendUnavailableError: () => false,
  reportPossibleBackendDown: vi.fn(),
}));

const axios = (await import('axios')).default;
const { tokenRefreshManager, tokenStorage } = await import('./token');

function rejected(status: number, detail: string): AxiosError {
  return new AxiosError('fail', 'ERR', undefined, undefined, {
    status,
    data: { detail },
  } as AxiosResponse);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  cloud.set.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('refresh token rotation', () => {
  it('stores the rotated refresh token and mirrors it to CloudStorage', async () => {
    tokenStorage.setTokens('old-access', 'old-refresh');
    cloud.set.mockClear();
    const post = vi.spyOn(axios, 'post').mockResolvedValueOnce({
      data: { access_token: 'new-access', refresh_token: 'new-refresh' },
    });

    await expect(tokenRefreshManager.refreshAccessToken()).resolves.toBe('new-access');

    expect(post).toHaveBeenCalledWith(
      expect.any(String),
      { refresh_token: 'old-refresh', rotate: true },
      expect.any(Object),
    );
    expect(tokenStorage.getAccessToken()).toBe('new-access');
    expect(tokenStorage.getRefreshToken()).toBe('new-refresh');
    expect(cloud.set).toHaveBeenCalledWith('refresh_token', 'new-refresh');
  });

  it('keeps the stored refresh token when an older backend does not rotate it', async () => {
    tokenStorage.setTokens('old-access', 'same-refresh');
    vi.spyOn(axios, 'post').mockResolvedValueOnce({ data: { access_token: 'new-access' } });

    await expect(tokenRefreshManager.refreshAccessToken()).resolves.toBe('new-access');
    expect(tokenStorage.getRefreshToken()).toBe('same-refresh');
  });

  it('continues with the token another tab rotated a moment ago', async () => {
    tokenStorage.setTokens('old-access', 'shared-refresh');
    const post = vi
      .spyOn(axios, 'post')
      .mockImplementationOnce(async () => {
        // The other tab finished first and stored its new refresh token.
        localStorage.setItem('refresh_token', 'other-tab-refresh');
        throw rejected(401, 'Refresh token was already rotated');
      })
      .mockResolvedValueOnce({
        data: { access_token: 'retry-access', refresh_token: 'retry-refresh' },
      });

    await expect(tokenRefreshManager.refreshAccessToken()).resolves.toBe('retry-access');
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[1][1]).toEqual({ refresh_token: 'other-tab-refresh', rotate: true });
    expect(tokenStorage.getRefreshToken()).toBe('retry-refresh');
    expect(tokenRefreshManager.lastFailureWasRejection).toBe(false);
  });

  it('treats any other 401 as a rejected session without retrying', async () => {
    tokenStorage.setTokens('old-access', 'stolen-refresh');
    const post = vi
      .spyOn(axios, 'post')
      .mockRejectedValueOnce(
        rejected(401, 'Refresh token reuse detected; all sessions were signed out'),
      );

    await expect(tokenRefreshManager.refreshAccessToken()).resolves.toBeNull();
    expect(post).toHaveBeenCalledTimes(1);
    expect(tokenRefreshManager.lastFailureWasRejection).toBe(true);
  });
});
