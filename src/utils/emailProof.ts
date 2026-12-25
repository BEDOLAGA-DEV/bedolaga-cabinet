import type { User } from '../types';
import { getApiErrorCode } from './api-error';

/**
 * Address status in the profile. `email_verified` only means the address can sign
 * in; ownership is `email_proven`. A backend without the field keeps the old meaning.
 */
export type EmailProofState = 'none' | 'proven' | 'notProven' | 'unverified';

export function emailProofState(
  user: Pick<User, 'email' | 'email_verified' | 'email_proven'>,
): EmailProofState {
  if (!user.email) return 'none';
  const proven = user.email_proven ?? user.email_verified;
  if (proven) return 'proven';
  return user.email_verified ? 'notProven' : 'unverified';
}

/** 403 `login_required_to_verify`: this account must sign in with Telegram or a social login first. */
export function isLoginRequiredToVerify(err: unknown): boolean {
  return getApiErrorCode(err) === 'login_required_to_verify';
}
