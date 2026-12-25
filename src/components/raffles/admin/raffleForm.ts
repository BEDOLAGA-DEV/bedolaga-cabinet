import {
  PROFILE_FIELDS,
  type AdminRaffleDetail,
  type CarryOverMode,
  type I18nText,
  type ProfileField,
  type ProfileFieldFlags,
  type ProfileMode,
  type RaffleWriteFields,
} from '@/api/raffles';
import { toZonedInput } from '@/utils/raffle';

export interface RaffleFormState {
  title_i18n: I18nText;
  description_i18n: I18nText;
  rules_i18n: I18nText;
  banner_media_path: string | null;
  accrual_starts_at: string;
  accrual_ends_at: string;
  draw_at: string;
  stream_url: string;
  timezone: string;
  profile_mode: ProfileMode;
  profile_fields: Record<ProfileField, ProfileFieldFlags>;
  one_prize_per_user: boolean;
  carry_over_mode: CarryOverMode;
  winner_carry_over_mode: CarryOverMode;
  carry_over_target_id: string;
  excluded_payment_methods: string[];
  exclude_admins: boolean;
  auto_freeze_enabled: boolean;
  auto_freeze_minutes: string;
  publish_numbers_after_draw: boolean;
  count_recurrent_payments: boolean;
  /** Пусто — без лимита. */
  max_tickets_per_user: string;
}

export const MAX_TICKETS_PER_USER_LIMIT = 1_000_000;

export const DEFAULT_PROFILE_FIELDS: Record<ProfileField, ProfileFieldFlags> = {
  last_name: { enabled: true, required: true },
  first_name: { enabled: true, required: true },
  middle_name: { enabled: true, required: false },
  phone: { enabled: true, required: true },
  telegram_username: { enabled: true, required: false },
  whatsapp: { enabled: true, required: false },
  preferred_contact: { enabled: true, required: false },
};

export function emptyForm(): RaffleFormState {
  return {
    title_i18n: {},
    description_i18n: {},
    rules_i18n: {},
    banner_media_path: null,
    accrual_starts_at: '',
    accrual_ends_at: '',
    draw_at: '',
    stream_url: '',
    timezone: 'Europe/Moscow',
    profile_mode: 'before_draw',
    profile_fields: { ...DEFAULT_PROFILE_FIELDS },
    one_prize_per_user: true,
    carry_over_mode: 'burn',
    winner_carry_over_mode: 'burn',
    carry_over_target_id: '',
    excluded_payment_methods: ['apple_iap'],
    exclude_admins: true,
    auto_freeze_enabled: true,
    auto_freeze_minutes: '30',
    publish_numbers_after_draw: false,
    count_recurrent_payments: true,
    max_tickets_per_user: '',
  };
}

export function formFromDetail(d: AdminRaffleDetail): RaffleFormState {
  const fields = { ...DEFAULT_PROFILE_FIELDS };
  for (const f of PROFILE_FIELDS) {
    const flags = d.profile_fields?.[f];
    if (flags) fields[f] = { enabled: Boolean(flags.enabled), required: Boolean(flags.required) };
  }
  return {
    title_i18n: d.title_i18n ?? {},
    description_i18n: d.description_i18n ?? {},
    rules_i18n: d.rules_i18n ?? {},
    banner_media_path: d.banner_media_path,
    accrual_starts_at: toZonedInput(d.accrual_starts_at, d.timezone),
    accrual_ends_at: toZonedInput(d.accrual_ends_at, d.timezone),
    draw_at: toZonedInput(d.draw_at, d.timezone),
    stream_url: d.stream_url ?? '',
    timezone: d.timezone,
    profile_mode: d.profile_mode,
    profile_fields: fields,
    one_prize_per_user: d.one_prize_per_user,
    carry_over_mode: d.carry_over_mode,
    winner_carry_over_mode: d.winner_carry_over_mode,
    carry_over_target_id: d.carry_over_target_id != null ? String(d.carry_over_target_id) : '',
    excluded_payment_methods: [...(d.excluded_payment_methods ?? [])],
    exclude_admins: d.exclude_admins,
    auto_freeze_enabled: d.auto_freeze_minutes_before_draw != null,
    auto_freeze_minutes: String(d.auto_freeze_minutes_before_draw ?? 30),
    publish_numbers_after_draw: d.publish_numbers_after_draw,
    count_recurrent_payments: d.count_recurrent_payments ?? true,
    max_tickets_per_user: d.max_tickets_per_user != null ? String(d.max_tickets_per_user) : '',
  };
}

/**
 * Форма → поля запроса. Даты уходят без смещения: сервер читает их в TZ розыгрыша.
 * `pd_consent_text_i18n` бэкенд больше не принимает (422): текст согласия — юридическая страница.
 */
export function formToPayload(f: RaffleFormState): RaffleWriteFields {
  const minutes = Number(f.auto_freeze_minutes);
  return {
    title_i18n: f.title_i18n,
    description_i18n: f.description_i18n,
    rules_i18n: f.rules_i18n,
    banner_media_path: f.banner_media_path,
    accrual_starts_at: f.accrual_starts_at,
    accrual_ends_at: f.accrual_ends_at,
    draw_at: f.draw_at,
    stream_url: f.stream_url.trim() || null,
    timezone: f.timezone.trim(),
    profile_mode: f.profile_mode,
    profile_fields: f.profile_fields,
    one_prize_per_user: f.one_prize_per_user,
    carry_over_mode: f.carry_over_mode,
    winner_carry_over_mode: f.winner_carry_over_mode,
    carry_over_target_id: f.carry_over_target_id ? Number(f.carry_over_target_id) : null,
    excluded_payment_methods: [...f.excluded_payment_methods].sort(),
    exclude_admins: f.exclude_admins,
    auto_freeze_minutes_before_draw:
      f.auto_freeze_enabled && Number.isFinite(minutes) ? Math.trunc(minutes) : null,
    publish_numbers_after_draw: f.publish_numbers_after_draw,
    count_recurrent_payments: f.count_recurrent_payments,
    max_tickets_per_user: f.max_tickets_per_user.trim()
      ? Math.trunc(Number(f.max_tickets_per_user.trim()))
      : null,
  };
}

export type FormError =
  | 'title_required'
  | 'dates_required'
  | 'accrual_window_invalid'
  | 'draw_before_accrual_end'
  | 'stream_url_must_be_https'
  | 'invalid_auto_freeze_minutes'
  | 'invalid_max_tickets_per_user';

export function validateForm(f: RaffleFormState): FormError | null {
  if (!Object.values(f.title_i18n).some((v) => v?.trim())) return 'title_required';
  if (!f.accrual_starts_at || !f.accrual_ends_at || !f.draw_at) return 'dates_required';
  if (f.accrual_ends_at <= f.accrual_starts_at) return 'accrual_window_invalid';
  if (f.draw_at < f.accrual_ends_at) return 'draw_before_accrual_end';
  if (f.stream_url.trim() && !/^https:\/\//i.test(f.stream_url.trim()))
    return 'stream_url_must_be_https';
  if (f.auto_freeze_enabled) {
    const m = Number(f.auto_freeze_minutes);
    if (!Number.isInteger(m) || m < 0 || m > 7 * 24 * 60) return 'invalid_auto_freeze_minutes';
  }
  const limit = f.max_tickets_per_user.trim();
  if (limit) {
    if (!/^\d+$/.test(limit)) return 'invalid_max_tickets_per_user';
    const n = Number(limit);
    if (n < 1 || n > MAX_TICKETS_PER_USER_LIMIT) return 'invalid_max_tickets_per_user';
  }
  return null;
}
