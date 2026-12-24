import { describe, expect, it, vi } from 'vitest';
import { adminErrorText } from './adminErrors';

const t = (key: string, options?: Record<string, unknown>) =>
  options ? `${key} ${JSON.stringify(options)}` : key;
const money = (kopeks: number) => `${kopeks / 100} ₽`;

/**
 * Английские ответы ручек бота не попадают админу на экран: известные — словами,
 * русские — как есть, незнакомые — общей фразой.
 */
describe('adminErrorText', () => {
  it('нехватка баланса — суммы в рублях, а не копейки', () => {
    expect(adminErrorText('Insufficient balance. Current: 5000, requested: 10000', t, money)).toBe(
      'admin.users.errors.insufficientBalance {"current":"50 ₽","requested":"100 ₽"}',
    );
  });

  it('частые отказы переводятся', () => {
    expect(adminErrorText('User cannot be their own referrer', t, money)).toBe(
      'admin.users.errors.selfReferrer',
    );
    expect(
      adminErrorText(
        'User already has an active subscription for this tariff. Extend it instead.',
        t,
        money,
      ),
    ).toBe('admin.users.errors.tariffTaken');
    expect(adminErrorText('User not found in panel', t, money)).toBe(
      'admin.users.errors.notInPanel',
    );
    expect(adminErrorText('User not found', t, money)).toBe('admin.users.errors.userNotFound');
  });

  it('отказы добавления трафика и границы прав переводятся', () => {
    expect(
      adminErrorText('Traffic was not added: panel is unavailable, try again later', t, money),
    ).toBe('admin.users.errors.trafficPanelUnavailable');
    expect(
      adminErrorText(
        'Traffic was not added: Panel identity or cumulative counter changed',
        t,
        money,
      ),
    ).toBe('admin.users.errors.trafficAccountingConflict');
    expect(
      adminErrorText(
        'This account is listed in ADMIN_IDS/ADMIN_EMAILS and cannot be changed here',
        t,
        money,
      ),
    ).toBe('admin.users.errors.ownerProtected');
    expect(
      adminErrorText('Cannot change a user whose role level is at or above your own', t, money),
    ).toBe('admin.users.errors.roleLevel');
    expect(
      adminErrorText(
        'Subscription changed while it was being extended; reload it and try again',
        t,
        money,
      ),
    ).toBe('admin.users.errors.subscriptionChanged');
  });

  it('русский текст бота — как есть', () => {
    expect(adminErrorText('Ошибка удаления устройства', t, money)).toBe(
      'Ошибка удаления устройства',
    );
  });

  it('незнакомый английский и пустой ответ — общая фраза', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(adminErrorText('Something exploded: stack', t, money)).toBe(
      'admin.users.errors.generic',
    );
    expect(adminErrorText('', t, money)).toBe('admin.users.errors.generic');
    expect(adminErrorText(null, t, money)).toBe('admin.users.errors.generic');
    warn.mockRestore();
  });
});
