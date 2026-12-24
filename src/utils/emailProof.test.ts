import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it } from 'vitest';
import { emailProofState, isLoginRequiredToVerify } from './emailProof';

function axiosError(status: number, detail: unknown): AxiosError {
  const headers = new AxiosHeaders();
  const config = { headers };
  return new AxiosError(
    'Request failed',
    'ERR_BAD_REQUEST',
    config,
    {},
    {
      status,
      statusText: '',
      headers,
      config,
      data: { detail },
    },
  );
}

describe('emailProofState', () => {
  it('has no status without an address', () => {
    expect(emailProofState({ email: null, email_verified: true, email_proven: true })).toBe('none');
  });

  it('shows an address as confirmed only when ownership is proven', () => {
    expect(emailProofState({ email: 'a@b.cd', email_verified: true, email_proven: true })).toBe(
      'proven',
    );
  });

  it('separates an address that signs in but is not proven', () => {
    expect(emailProofState({ email: 'a@b.cd', email_verified: true, email_proven: false })).toBe(
      'notProven',
    );
  });

  it('keeps an unverified address unverified', () => {
    expect(emailProofState({ email: 'a@b.cd', email_verified: false, email_proven: false })).toBe(
      'unverified',
    );
  });

  it('falls back to email_verified when the backend has no email_proven', () => {
    expect(emailProofState({ email: 'a@b.cd', email_verified: true })).toBe('proven');
    expect(emailProofState({ email: 'a@b.cd', email_verified: false })).toBe('unverified');
  });
});

describe('isLoginRequiredToVerify', () => {
  it('detects the 403 code from email confirmation and email change', () => {
    const err = axiosError(403, { code: 'login_required_to_verify', message: 'Sign in' });
    expect(isLoginRequiredToVerify(err)).toBe(true);
  });

  it('ignores other codes, string details and non-axios errors', () => {
    expect(isLoginRequiredToVerify(axiosError(403, { code: 'account_login_required' }))).toBe(
      false,
    );
    expect(isLoginRequiredToVerify(axiosError(400, 'login_required_to_verify'))).toBe(false);
    expect(isLoginRequiredToVerify(new Error('login_required_to_verify'))).toBe(false);
  });
});
