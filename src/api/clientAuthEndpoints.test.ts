import { describe, expect, it } from 'vitest';
import { isAuthEndpoint, isOptionalAuthEndpoint } from './client';

describe('session header routing', () => {
  it('sends the session to the owner landing routes under the public prefix', () => {
    expect(isAuthEndpoint('/cabinet/landing/purchases/pending')).toBe(false);
    expect(isAuthEndpoint('/cabinet/landing/purchase/abc/activate')).toBe(false);
  });

  it('keeps the public landing routes without the session', () => {
    expect(isAuthEndpoint('/cabinet/landing/purchase/abc')).toBe(true);
    expect(isAuthEndpoint('/cabinet/landing/activate/abc')).toBe(true);
    expect(isAuthEndpoint('/cabinet/landing/gift/abc/claim')).toBe(true);
    expect(isAuthEndpoint('/cabinet/landing/purchase/abc/activate/extra')).toBe(true);
  });

  it('opens the public raffle numbers without the session, other raffle routes keep it', () => {
    expect(isAuthEndpoint('/cabinet/raffles/public/3/numbers')).toBe(true);
    expect(isAuthEndpoint('/cabinet/raffles/3/numbers')).toBe(false);
    expect(isAuthEndpoint('/cabinet/raffles/summary')).toBe(false);
  });

  it('attaches an existing session to email confirmation only', () => {
    expect(isOptionalAuthEndpoint('/cabinet/auth/email/verify')).toBe(true);
    expect(isOptionalAuthEndpoint('/cabinet/auth/email/verify?x=1')).toBe(true);
    expect(isOptionalAuthEndpoint('/cabinet/auth/email/login')).toBe(false);
    expect(isOptionalAuthEndpoint(undefined)).toBe(false);
  });
});
