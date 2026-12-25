import { describe, expect, it } from 'vitest';
import { isDisputableTransaction, type UserTransactionItem } from '../api/adminUsers';
import { getRiskConfirmationRequired, withdrawalHoldState } from './withdrawalRisk';

describe('getRiskConfirmationRequired', () => {
  it('reads score and threshold from the 409 object detail', () => {
    const err = {
      response: {
        status: 409,
        data: {
          detail: {
            code: 'risk_confirmation_required',
            message: 'Высокий риск (85). Подтвердите одобрение в боте или обновите кабинет',
            risk_score: 85,
            threshold: 70,
          },
        },
      },
    };
    expect(getRiskConfirmationRequired(err)).toEqual({ riskScore: 85, threshold: 70 });
  });

  it('ignores other errors, including string details', () => {
    expect(
      getRiskConfirmationRequired({
        response: { status: 400, data: { detail: 'Заявка уже обработана' } },
      }),
    ).toBeNull();
    expect(
      getRiskConfirmationRequired({
        response: { status: 409, data: { detail: { code: 'other' } } },
      }),
    ).toBeNull();
    expect(getRiskConfirmationRequired(new Error('x'))).toBeNull();
  });
});

describe('withdrawalHoldState', () => {
  it('marks pending requests by hold, and nothing for old backends or closed requests', () => {
    expect(withdrawalHoldState({ status: 'pending', is_amount_held: true })).toBe('held');
    expect(withdrawalHoldState({ status: 'pending', is_amount_held: false })).toBe('legacy');
    expect(withdrawalHoldState({ status: 'pending' })).toBeNull();
    expect(withdrawalHoldState({ status: 'approved', is_amount_held: true })).toBeNull();
  });
});

describe('isDisputableTransaction', () => {
  const tx = (patch: Partial<UserTransactionItem>): UserTransactionItem => ({
    id: 1,
    type: 'deposit',
    amount_kopeks: 10000,
    amount_rubles: 100,
    description: null,
    payment_method: 'yookassa',
    is_completed: true,
    created_at: '2026-12-18T09:00:00Z',
    ...patch,
  });

  it('allows top-ups and provider subscription payments that are not disputed yet', () => {
    expect(isDisputableTransaction(tx({}))).toBe(true);
    expect(isDisputableTransaction(tx({ type: 'subscription_payment' }))).toBe(true);
  });

  it('refuses balance, manual and already disputed rows', () => {
    expect(
      isDisputableTransaction(tx({ type: 'subscription_payment', payment_method: 'balance' })),
    ).toBe(false);
    expect(
      isDisputableTransaction(tx({ type: 'subscription_payment', payment_method: 'manual' })),
    ).toBe(false);
    expect(
      isDisputableTransaction(tx({ type: 'subscription_payment', payment_method: null })),
    ).toBe(false);
    expect(isDisputableTransaction(tx({ disputed_at: '2026-12-18T09:00:00Z' }))).toBe(false);
    expect(isDisputableTransaction(tx({ type: 'referral_reward' }))).toBe(false);
  });
});
