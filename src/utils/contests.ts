import axios from 'axios';
import type { ContestInfo } from '../api/contests';

export type ContestPrizeBadge =
  | { kind: 'days'; days: number }
  | { kind: 'amount'; kopeks: number }
  | { kind: 'custom'; text: string };

/**
 * The prize badge comes only from server-computed fields. Both null on a
 * non-custom prize means the server would not pay it, so no badge is shown.
 */
export function contestPrizeBadge(
  contest: Pick<ContestInfo, 'prize_type' | 'prize_value' | 'prize_days' | 'prize_amount_kopeks'>,
): ContestPrizeBadge | null {
  if (typeof contest.prize_days === 'number') return { kind: 'days', days: contest.prize_days };
  if (typeof contest.prize_amount_kopeks === 'number') {
    return { kind: 'amount', kopeks: contest.prize_amount_kopeks };
  }
  if (contest.prize_type === 'custom' && contest.prize_value) {
    return { kind: 'custom', text: contest.prize_value };
  }
  return null;
}

export type ContestErrorKind = 'retry' | 'finished' | 'other';

const FINISHED_DETAILS = new Set([
  'You have already played this round',
  'Contest round not found or already finished',
  'This contest is disabled',
]);

/**
 * retry: transient failure before commit, nothing saved, the same answer can be sent again.
 * finished: the round can no longer be played by this user; close the game and refresh the list.
 */
export function classifyContestError(err: unknown): ContestErrorKind {
  if (!axios.isAxiosError(err) || !err.response) return 'other';
  const detail: unknown = err.response.data?.detail;
  if (err.response.status === 503) return 'retry';
  if (typeof detail === 'string' && FINISHED_DETAILS.has(detail)) return 'finished';
  return 'other';
}

/** Control characters (Unicode Cc) make the server reject the answer with 400. */
export function sanitizeContestAnswer(value: string): string {
  return value.replace(/\p{Cc}/gu, '').trim();
}
