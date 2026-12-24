// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('@telegram-apps/sdk-react', () => ({
  getCloudStorageItem: vi.fn(async () => ''),
  setCloudStorageItem: vi.fn(async () => {}),
  deleteCloudStorageItem: vi.fn(async () => {}),
}));

const { applyReissuedSession, useAuthStore } = await import('./auth');
const { tokenStorage } = await import('../utils/token');

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

it('replaces the revoked tokens with the session issued for this client', () => {
  tokenStorage.setTokens('revoked-access', 'revoked-refresh');
  expect(
    applyReissuedSession({
      access_token: 'fresh-access',
      refresh_token: 'fresh-refresh',
    }),
  ).toBe(true);
  expect(tokenStorage.getAccessToken()).toBe('fresh-access');
  expect(tokenStorage.getRefreshToken()).toBe('fresh-refresh');
  expect(useAuthStore.getState().accessToken).toBe('fresh-access');
});

it('ignores responses without a session (older backend)', () => {
  tokenStorage.setTokens('access', 'refresh');
  expect(applyReissuedSession(undefined)).toBe(false);
  expect(applyReissuedSession(null)).toBe(false);
  expect(tokenStorage.getRefreshToken()).toBe('refresh');
});
