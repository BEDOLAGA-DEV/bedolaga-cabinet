import { AxiosError, type AxiosResponse } from 'axios';
import { describe, expect, it } from 'vitest';
import { classifyContestError, contestPrizeBadge, sanitizeContestAnswer } from './contests';

function apiError(status: number, detail: unknown): AxiosError {
  return new AxiosError('fail', 'ERR', undefined, undefined, {
    status,
    data: { detail },
  } as AxiosResponse);
}

describe('contestPrizeBadge', () => {
  const base = {
    prize_type: 'days',
    prize_value: '3',
    prize_days: null,
    prize_amount_kopeks: null,
  };

  it('uses server-computed days', () => {
    expect(contestPrizeBadge({ ...base, prize_days: 3 })).toEqual({ kind: 'days', days: 3 });
  });

  it('uses server-computed kopeks for balance prizes', () => {
    expect(
      contestPrizeBadge({
        ...base,
        prize_type: 'balance',
        prize_value: '500',
        prize_amount_kopeks: 500,
      }),
    ).toEqual({ kind: 'amount', kopeks: 500 });
  });

  it('shows custom prize text verbatim', () => {
    expect(contestPrizeBadge({ ...base, prize_type: 'custom', prize_value: 'Hoodie' })).toEqual({
      kind: 'custom',
      text: 'Hoodie',
    });
  });

  it('hides the badge when the server would not pay the prize', () => {
    expect(contestPrizeBadge({ ...base, prize_value: '10.5' })).toBeNull();
    expect(contestPrizeBadge({ ...base, prize_type: 'traffic', prize_value: '5' })).toBeNull();
    expect(contestPrizeBadge({ ...base, prize_type: 'balance', prize_value: '' })).toBeNull();
  });
});

describe('classifyContestError', () => {
  it('offers a retry only for 503', () => {
    expect(
      classifyContestError(apiError(503, 'Could not process the answer, please try again')),
    ).toBe('retry');
  });

  it('closes the game when the round is already played or gone', () => {
    expect(classifyContestError(apiError(400, 'You have already played this round'))).toBe(
      'finished',
    );
    expect(classifyContestError(apiError(404, 'Contest round not found or already finished'))).toBe(
      'finished',
    );
  });

  it('keeps the game open for format errors', () => {
    expect(classifyContestError(apiError(400, 'Invalid answer format'))).toBe('other');
    expect(classifyContestError(new Error('x'))).toBe('other');
  });
});

describe('sanitizeContestAnswer', () => {
  it('drops control characters and trims', () => {
    expect(sanitizeContestAnswer(' VPN\u0000\t\n ')).toBe('VPN');
    expect(sanitizeContestAnswer('🌐 ключ')).toBe('🌐 ключ');
  });
});
