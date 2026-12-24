import { useCallback, useState } from 'react';
import { isAxiosError } from 'axios';
import { authApi } from '../api/auth';
import { useAuthStore } from '../store/auth';

/**
 * The purchase and gift pages hand out an auto-login token once: it lives
 * 15 minutes and later status responses carry null. Keep the first non-null
 * value for the life of the page.
 */
export function useRetainedAutoLoginToken(value: string | null | undefined): string | null {
  const [kept, setKept] = useState<string | null>(null);
  if (value && kept === null) {
    // Derived state: React re-renders right away with the stored value.
    setKept(value);
  }
  return kept ?? value ?? null;
}

/** signed-in; expired: the token was refused (401), sign in with a password; failed: try again. */
export type AutoLoginOutcome = 'signed-in' | 'expired' | 'failed';

export function useAutoLogin(): (token: string) => Promise<AutoLoginOutcome> {
  const setTokens = useAuthStore((s) => s.setTokens);
  const setUser = useAuthStore((s) => s.setUser);
  const checkAdminStatus = useAuthStore((s) => s.checkAdminStatus);

  return useCallback(
    async (token: string) => {
      try {
        const response = await authApi.autoLogin(token);
        setTokens(response.access_token, response.refresh_token);
        setUser(response.user);
        await checkAdminStatus();
        return 'signed-in';
      } catch (err) {
        if (isAxiosError(err) && err.response?.status === 401) return 'expired';
        return 'failed';
      }
    },
    [setTokens, setUser, checkAdminStatus],
  );
}
