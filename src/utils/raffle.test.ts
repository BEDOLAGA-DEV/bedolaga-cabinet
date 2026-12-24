import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  emptyForm,
  formFromDetail,
  formToPayload,
  validateForm,
} from '@/components/raffles/admin/raffleForm';
import type { AdminRaffleDetail } from '@/api/raffles';
import type { TFunction } from 'i18next';
import {
  catchUpChoiceFromError,
  completionMessage,
  diffFields,
  formatRubles,
  isCapReachedAward,
  isFieldEditable,
  numbersHashInput,
  raffleErrorMessage,
  parseThresholdRows,
  raffleBannerDismissKey,
  rublesToKopeks,
  ticketStatusKey,
  toZonedInput,
  verifyNumbersHash,
} from './raffle';

describe('суммы порогов', () => {
  it('рубли из поля ввода превращаются в копейки', () => {
    expect(rublesToKopeks('500')).toBe(50000);
    expect(rublesToKopeks('1 000,50')).toBe(100050);
    expect(rublesToKopeks('0')).toBeNull();
    expect(rublesToKopeks('abc')).toBeNull();
    expect(rublesToKopeks('1.234')).toBeNull();
  });

  it('знак рубля приклеен неразрывным пробелом', () => {
    expect(formatRubles(100000)).toMatch(/^1\s000\u00A0₽$/);
  });

  it('проверяет строки и сортирует пороги по сумме', () => {
    const { items, errors } = parseThresholdRows([
      { key: 'a', amount: '1000', tickets: '5' },
      { key: 'b', amount: '500', tickets: '2' },
      { key: 'c', amount: '500', tickets: '3' },
      { key: 'd', amount: '', tickets: '1' },
      { key: 'e', amount: '2000', tickets: '20000' },
    ]);
    expect(items).toEqual([
      { min_amount_kopeks: 50000, tickets: 2 },
      { min_amount_kopeks: 100000, tickets: 5 },
    ]);
    expect(errors).toEqual({ c: 'duplicate', d: 'invalid', e: 'too_many' });
  });
});

describe('даты в TZ розыгрыша', () => {
  it('UTC с сервера показывается в поясе розыгрыша', () => {
    expect(toZonedInput('2027-01-01T18:00:00Z', 'Europe/Moscow')).toBe('2027-01-01T21:00');
    expect(toZonedInput(null, 'Europe/Moscow')).toBe('');
  });
});

describe('PATCH только с изменёнными полями', () => {
  it('не отправляет неизменённые и пустые эквивалентные значения', () => {
    const initial = { title_i18n: { ru: 'A' }, stream_url: null, draw_at: '2027-01-01T10:00' };
    const current = {
      title_i18n: { ru: 'A', en: '' },
      stream_url: null,
      draw_at: '2027-01-02T10:00',
    };
    expect(diffFields(initial, current)).toEqual({ draw_at: '2027-01-02T10:00' });
  });

  it('после заморозки редактируются только тексты, баннер и трансляция', () => {
    expect(isFieldEditable('frozen', 'stream_url')).toBe(true);
    expect(isFieldEditable('frozen', 'draw_at')).toBe(false);
    expect(isFieldEditable('active', 'draw_at')).toBe(true);
    expect(isFieldEditable('completed', 'profile_mode')).toBe(false);
  });
});

describe('ключи статусов билетов', () => {
  it('неизвестный статус не превращается в сырой ключ', () => {
    expect(ticketStatusKey('won')).toBe('raffle.ticketStatus.won');
    expect(ticketStatusKey('weird')).toBe('raffle.ticketStatus.unknown');
  });
});

describe('обратная публикация: выбор догонки', () => {
  const err = (detail: unknown, status = 409) => ({
    isAxiosError: true,
    response: { status, data: { detail } },
  });

  it('достаёт число платежей и окно из 409 catch_up_choice_required', () => {
    expect(
      catchUpChoiceFromError(
        err({
          code: 'catch_up_choice_required',
          missed_payments: 3,
          paused_from: '2026-12-20T10:00:00+00:00',
          paused_until: '2026-12-24T09:00:00+00:00',
        }),
      ),
    ).toEqual({
      code: 'catch_up_choice_required',
      missed_payments: 3,
      paused_from: '2026-12-20T10:00:00+00:00',
      paused_until: '2026-12-24T09:00:00+00:00',
    });
  });

  it('другие ошибки и не-axios — null', () => {
    expect(catchUpChoiceFromError(err({ code: 'raffle_unpublished' }))).toBeNull();
    expect(catchUpChoiceFromError(err('catch_up_choice_required'))).toBeNull();
    expect(catchUpChoiceFromError(new Error('x'))).toBeNull();
  });
});

describe('форма розыгрыша: автосписания и лимит билетов', () => {
  const valid = () => ({
    ...emptyForm(),
    title_i18n: { ru: 'Р' },
    accrual_starts_at: '2027-01-01T00:00',
    accrual_ends_at: '2027-01-10T00:00',
    draw_at: '2027-01-11T18:00',
  });

  it('пустой лимит — null, число — целое; текст согласия не отправляется', () => {
    const payload = formToPayload(valid());
    expect(payload.max_tickets_per_user).toBeNull();
    expect(payload.count_recurrent_payments).toBe(true);
    expect('pd_consent_text_i18n' in payload).toBe(false);
    expect(formToPayload({ ...valid(), max_tickets_per_user: '25' }).max_tickets_per_user).toBe(25);
  });

  it('лимит вне 1…1 000 000 не проходит проверку', () => {
    expect(validateForm({ ...valid(), max_tickets_per_user: '' })).toBeNull();
    expect(validateForm({ ...valid(), max_tickets_per_user: '1000000' })).toBeNull();
    expect(validateForm({ ...valid(), max_tickets_per_user: '0' })).toBe(
      'invalid_max_tickets_per_user',
    );
    expect(validateForm({ ...valid(), max_tickets_per_user: '1000001' })).toBe(
      'invalid_max_tickets_per_user',
    );
  });

  it('снятие лимита в PATCH — явный null в разнице', () => {
    const detail = {
      title_i18n: { ru: 'Р' },
      description_i18n: {},
      rules_i18n: {},
      banner_media_path: null,
      accrual_starts_at: '2027-01-01T00:00:00Z',
      accrual_ends_at: '2027-01-10T00:00:00Z',
      draw_at: '2027-01-11T18:00:00Z',
      stream_url: null,
      timezone: 'UTC',
      profile_mode: 'none',
      profile_fields: {},
      one_prize_per_user: true,
      carry_over_mode: 'burn',
      winner_carry_over_mode: 'burn',
      carry_over_target_id: null,
      excluded_payment_methods: [],
      exclude_admins: true,
      auto_freeze_minutes_before_draw: null,
      publish_numbers_after_draw: false,
      count_recurrent_payments: false,
      max_tickets_per_user: 10,
    } as unknown as AdminRaffleDetail;
    const initial = formFromDetail(detail);
    expect(initial.count_recurrent_payments).toBe(false);
    expect(initial.max_tickets_per_user).toBe('10');
    const changes = diffFields(
      formToPayload(initial),
      formToPayload({ ...initial, max_tickets_per_user: '', count_recurrent_payments: true }),
    );
    expect(changes).toEqual({ max_tickets_per_user: null, count_recurrent_payments: true });
  });

  it('новые поля меняются только до заморозки', () => {
    expect(isFieldEditable('active', 'max_tickets_per_user')).toBe(true);
    expect(isFieldEditable('frozen', 'max_tickets_per_user')).toBe(false);
    expect(isFieldEditable('frozen', 'count_recurrent_payments')).toBe(false);
  });
});

describe('контрольная сумма публичного списка номеров', () => {
  const items = [
    { live_number: 2, public_code: 'BBBB-2222', excluded: true },
    { live_number: 1, public_code: 'AAAA-1111', excluded: false },
  ];
  const expected = createHash('sha256').update('1:AAAA-1111\n2:BBBB-2222').digest('hex');

  it('строки «номер:код» по возрастанию, включая выбывшие', () => {
    expect(numbersHashInput(items)).toBe('1:AAAA-1111\n2:BBBB-2222');
  });

  it('совпадает с sha256 сервера, расхождение и пустой хэш различимы', async () => {
    expect(await verifyNumbersHash(items, expected)).toBe(true);
    expect(await verifyNumbersHash(items, expected.toUpperCase())).toBe(true);
    expect(await verifyNumbersHash(items.slice(1), expected)).toBe(false);
    expect(await verifyNumbersHash(items, null)).toBeNull();
  });
});

describe('баннер на главной', () => {
  it('ключ скрытия различает статус розыгрыша', () => {
    expect(raffleBannerDismissKey(3, 'active')).toBe('3:active');
    expect(raffleBannerDismissKey(3, 'frozen')).not.toBe(raffleBannerDismissKey(3, 'active'));
  });
});

describe('второй круг решений владельца', () => {
  const t = ((key: string, opts?: Record<string, unknown>) =>
    opts ? `${key}${JSON.stringify(opts)}` : key) as unknown as TFunction;

  it('итог завершения показывает сгоревшие сверх лимита цели только когда они есть', () => {
    expect(completionMessage({ moved: 5, burned: 2, burned_over_cap: 0 }, t)).toBe(
      'admin.raffles.completed{"moved":5,"burned":2}',
    );
    expect(completionMessage({ moved: 5, burned: 2 }, t)).not.toContain('completedOverCap');
    expect(completionMessage({ moved: 5, burned: 3, burned_over_cap: 2 }, t)).toBe(
      'admin.raffles.completed{"moved":5,"burned":3} admin.raffles.completedOverCap{"count":2}',
    );
  });

  it('«лимит исчерпан» — активное начисление с порогом и без билетов', () => {
    expect(
      isCapReachedAward({ status: 'active', tickets_count: 0, threshold_min_kopeks: 50000 }),
    ).toBe(true);
    expect(
      isCapReachedAward({ status: 'active', tickets_count: 0, threshold_min_kopeks: null }),
    ).toBe(false);
    expect(
      isCapReachedAward({ status: 'late', tickets_count: 0, threshold_min_kopeks: 50000 }),
    ).toBe(false);
    expect(
      isCapReachedAward({ status: 'active', tickets_count: 2, threshold_min_kopeks: 50000 }),
    ).toBe(false);
  });

  it('заморозка скрытого розыгрыша — свой текст ошибки', () => {
    const err = {
      isAxiosError: true,
      response: { status: 409, data: { detail: { code: 'raffle_unpublished' } } },
    };
    expect(raffleErrorMessage(err, t)).toBe('raffle.errors.raffle_unpublished');
  });
});
