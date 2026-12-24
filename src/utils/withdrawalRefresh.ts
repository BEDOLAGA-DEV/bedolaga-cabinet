import type { QueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../store/auth';

/**
 * Creating or cancelling a withdrawal request moves money: the amount is held
 * from the balance at creation and returned on cancel. Refresh everything that
 * shows the balance, not only the withdrawal screens.
 */
export function refreshAfterWithdrawalChange(queryClient: QueryClient): void {
  for (const key of ['withdrawal-balance', 'withdrawal-history', 'balance', 'referral-info']) {
    void queryClient.invalidateQueries({ queryKey: [key] });
  }
  void useAuthStore
    .getState()
    .refreshUser()
    .catch(() => {});
}
