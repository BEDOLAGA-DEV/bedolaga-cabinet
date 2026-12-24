import { beforeEach, expect, it, vi } from 'vitest';

const post = vi.hoisted(() => vi.fn());
vi.mock('./client', () => ({ default: { post } }));

const { authApi } = await import('./auth');

beforeEach(() => post.mockReset());

it('keeps the poll secret out of the result and sends it with every poll', async () => {
  post.mockResolvedValueOnce({
    data: {
      token: 'deep-link-token-0001',
      poll_secret: 'poll-secret-0000000001',
      bot_username: 'bot',
      expires_in: 300,
    },
  });
  const issued = await authApi.requestDeepLinkToken();
  expect(issued).toEqual({ token: 'deep-link-token-0001', bot_username: 'bot', expires_in: 300 });

  post.mockRejectedValueOnce(Object.assign(new Error('pending'), { response: { status: 202 } }));
  await expect(authApi.pollDeepLinkToken('deep-link-token-0001', 'spring')).rejects.toThrow();
  post.mockResolvedValueOnce({ data: { access_token: 'a', refresh_token: 'r' } });
  await authApi.pollDeepLinkToken('deep-link-token-0001');

  for (const call of post.mock.calls.slice(1)) {
    expect(call[0]).toBe('/cabinet/auth/deeplink/poll');
    expect(call[1]).toMatchObject({
      token: 'deep-link-token-0001',
      poll_secret: 'poll-secret-0000000001',
    });
  }
  expect(post.mock.calls[1][1]).toMatchObject({ campaign_slug: 'spring' });
});

it('does not send a secret for a token this page did not request', async () => {
  post.mockResolvedValueOnce({ data: {} });
  await authApi.pollDeepLinkToken('foreign-token-00000001');
  expect(post.mock.calls[0][1]).toMatchObject({ poll_secret: undefined });
});
