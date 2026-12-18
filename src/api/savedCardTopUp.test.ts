// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import { balanceApi } from './balance';

const post = vi.hoisted(() => vi.fn());
vi.mock('./client', () => ({ default: { post } }));

beforeEach(() => {
  sessionStorage.clear();
  post.mockReset();
});

it('reuses the submitted checkout after an uncertain response and starts a new one after completion', async () => {
  post
    .mockRejectedValueOnce(new Error('timeout'))
    .mockResolvedValue({ data: { payment_id: '18' } });
  await expect(balanceApi.createSavedCardTopUp(63100, 7)).rejects.toThrow('timeout');
  await balanceApi.createSavedCardTopUp(63100, 7);
  const [first, retry] = post.mock.calls;
  expect(first).toEqual([
    '/cabinet/balance/topup/saved-card',
    {
      payment_method: 'yookassa',
      payment_option: 'saved_card',
      amount_kopeks: 63100,
      saved_card_id: 7,
      checkout_id: expect.any(String),
    },
  ]);
  expect(retry).toEqual(first);
  await balanceApi.createSavedCardTopUp(63100, 7);
  expect(post.mock.calls[2][1].checkout_id).not.toBe(first[1].checkout_id);
});
