import axios from 'axios';
import type { TFunction } from 'i18next';
import { getApiErrorCode, getApiErrorMessage } from './api-error';
import type { CatchUpChoiceRequired, RaffleThreshold, TicketStatus } from '../api/raffles';

/** Пороги и суммы розыгрыша — только рубли (копейки в API), независимо от валюты интерфейса. */
export function formatRubles(kopeks: number): string {
  const rub = (kopeks || 0) / 100;
  const text = rub.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
  return `${text}\u00A0₽`;
}

/** «1 000,50» / «1000.5» → 100050. Пусто, ноль и мусор → null. */
export function rublesToKopeks(input: string): number | null {
  const normalized = input.replace(/[\s\u00A0]/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const kopeks = Math.round(Number(normalized) * 100);
  return kopeks > 0 ? kopeks : null;
}

export function kopeksToRublesInput(kopeks: number): string {
  const rub = kopeks / 100;
  return Number.isInteger(rub) ? String(rub) : rub.toFixed(2);
}

function zonedParts(date: Date, timeZone: string): Record<string, string> {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}

/**
 * UTC-время с сервера → значение `datetime-local` в TZ розыгрыша. Обратно
 * отправляется без смещения: сервер сам читает его в TZ розыгрыша.
 */
export function toZonedInput(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    const p = zonedParts(date, timeZone);
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
  } catch {
    return iso.slice(0, 16);
  }
}

/** Дата и время в TZ браузера; подпись TZ розыгрыша показывает вызывающий. */
export function formatDateTime(iso: string | null | undefined, locale?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(iso: string | null | undefined, locale?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Осталось до момента: дни/часы/минуты/секунды; null — момент прошёл. */
export function countdownParts(targetIso: string, now: number) {
  const left = new Date(targetIso).getTime() - now;
  if (!Number.isFinite(left) || left <= 0) return null;
  const totalSeconds = Math.floor(left / 1000);
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
}

export const TICKET_STATUS_TONE: Record<TicketStatus, string> = {
  active: 'bg-success-500/15 text-success-400',
  pending_profile: 'bg-warning-500/15 text-warning-400',
  won: 'bg-accent-500/15 text-accent-400',
  burned: 'bg-dark-500/20 text-dark-400',
  annulled: 'bg-error-500/15 text-error-400',
  carried: 'bg-dark-500/20 text-dark-300',
};

export function ticketStatusKey(status: string): string {
  return status in TICKET_STATUS_TONE
    ? `raffle.ticketStatus.${status}`
    : 'raffle.ticketStatus.unknown';
}

// --- Пороги ------------------------------------------------------------------------

export interface ThresholdRow {
  key: string;
  amount: string;
  tickets: string;
}

export type ThresholdError = 'invalid' | 'duplicate' | 'too_many';

export const MAX_THRESHOLDS = 50;
export const MAX_TICKETS_PER_THRESHOLD = 10000;

/** Те же правила, что у PUT /thresholds: сумма > 0, билетов 1–10000, суммы без повторов, ≤ 50 строк. */
export function parseThresholdRows(rows: ThresholdRow[]): {
  items: RaffleThreshold[];
  errors: Record<string, ThresholdError>;
} {
  const errors: Record<string, ThresholdError> = {};
  const items: RaffleThreshold[] = [];
  const seen = new Map<number, string>();
  for (const row of rows) {
    const amount = rublesToKopeks(row.amount);
    const tickets = /^\d+$/.test(row.tickets.trim()) ? Number(row.tickets.trim()) : NaN;
    if (amount == null || !Number.isInteger(tickets) || tickets < 1) {
      errors[row.key] = 'invalid';
      continue;
    }
    if (tickets > MAX_TICKETS_PER_THRESHOLD) {
      errors[row.key] = 'too_many';
      continue;
    }
    if (seen.has(amount)) {
      errors[row.key] = 'duplicate';
      continue;
    }
    seen.set(amount, row.key);
    items.push({ min_amount_kopeks: amount, tickets });
  }
  items.sort((a, b) => a.min_amount_kopeks - b.min_amount_kopeks);
  return { items, errors };
}

// --- Ошибки API --------------------------------------------------------------------

/** Коды бэкенда, у которых есть свой перевод в `raffle.errors.*`. */
export const RAFFLE_ERROR_CODES = [
  'raffle_not_found',
  'raffles_disabled',
  'version_mismatch',
  'field_locked_in_status',
  'accrual_start_locked',
  'date_only_forward',
  'raffle_not_draft',
  'raffle_not_active',
  'raffle_not_frozen',
  'raffle_cancelled',
  'raffle_not_cancellable',
  'raffle_has_winners',
  'thresholds_required',
  'thresholds_locked',
  'prizes_locked',
  'prize_has_winners',
  'prize_quantity_below_taken_slots',
  'freeze_too_early',
  'unfreeze_after_lookup',
  'carry_over_target_invalid',
  'carry_over_target_self',
  'lookup_expired',
  'lookup_superseded',
  'lookup_without_owner',
  'lookup_not_found',
  'slot_taken',
  'no_free_slot',
  'slot_out_of_range',
  'ticket_not_active',
  'winner_conflict',
  'winner_not_confirmed',
  'excluded',
  'ticket_already_won',
  'owner_already_won',
  'owner_deleted',
  'out_of_range',
  'invalid_field',
  'title_required',
  'accrual_window_invalid',
  'draw_before_accrual_end',
  'invalid_timezone',
  'stream_url_must_be_https',
  'invalid_threshold',
  'duplicate_threshold_amount',
  'too_many_thresholds',
  'too_many_tickets',
  'prize_title_required',
  'invalid_prize_quantity',
  'invalid_send_time',
  'reminder_d0_after_draw',
  'duplicate_rule',
  'unknown_payment_method',
  'invalid_auto_freeze_minutes',
  'invalid_max_tickets_per_user',
  'raffle_unpublished',
  'catch_up_choice_required',
  'numbers_not_published',
  'rate_limited',
  'invalid_export_format',
  'file_too_large',
  'unsupported_media_type',
  'media_processing_failed',
  'media_storage_unavailable',
] as const;

const KNOWN = new Set<string>(RAFFLE_ERROR_CODES);

/** Ошибка ответа на языке интерфейса: свой перевод для известного кода, иначе текст/код. */
export function raffleErrorMessage(err: unknown, t: TFunction): string {
  const code = getApiErrorCode(err);
  if (code && KNOWN.has(code)) return t(`raffle.errors.${code}`);
  if (code) return t('raffle.errors.generic', { code });
  return getApiErrorMessage(err, t('raffle.errors.unknown'));
}

/**
 * `409 catch_up_choice_required` при обратной публикации: сколько платежей пришло
 * за время выключения и в каком окне. Любая другая ошибка — null.
 */
export function catchUpChoiceFromError(err: unknown): CatchUpChoiceRequired | null {
  if (getApiErrorCode(err) !== 'catch_up_choice_required' || !axios.isAxiosError(err)) return null;
  const detail = err.response?.data?.detail as Partial<CatchUpChoiceRequired> | undefined;
  return {
    code: 'catch_up_choice_required',
    missed_payments: Number(detail?.missed_payments) || 0,
    paused_from: typeof detail?.paused_from === 'string' ? detail.paused_from : '',
    paused_until: typeof detail?.paused_until === 'string' ? detail.paused_until : '',
  };
}

/** Ответы фиксации победителя, после которых ведущему нужно новое число. */
export const NEW_NUMBER_CODES = new Set([
  'excluded',
  'ticket_already_won',
  'owner_already_won',
  'owner_deleted',
  'out_of_range',
  'lookup_without_owner',
  'ticket_not_active',
]);

// --- Форма розыгрыша в админке ------------------------------------------------------

const TEXT_FIELDS = ['title_i18n', 'description_i18n', 'rules_i18n'];
const LATE_EDITABLE = new Set([...TEXT_FIELDS, 'banner_media_path', 'stream_url']);

/**
 * Можно ли менять поле в этом статусе — те же правила, что у PATCH на бэкенде:
 * после заморозки и после завершения — только тексты, баннер и трансляция.
 * Бэкенд проверяет присутствие поля в запросе, поэтому PATCH шлёт только разницу.
 */
export function isFieldEditable(status: RaffleStatusLike, field: string): boolean {
  if (status === 'draft' || status === 'active') return true;
  return LATE_EDITABLE.has(field);
}

type RaffleStatusLike = 'draft' | 'active' | 'frozen' | 'completed' | 'cancelled';

function stable(value: unknown): string {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined && v !== '')
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${k}:${stable(v)}`).join(',')}}`;
  }
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  return JSON.stringify(value ?? null);
}

/** Только изменённые ключи: PATCH без лишних полей не упирается в field_locked_in_status. */
export function diffFields<T extends object>(initial: T, current: T): Partial<T> {
  const out: Partial<T> = {};
  for (const key of Object.keys(current) as (keyof T)[]) {
    if (stable(initial[key]) !== stable(current[key])) out[key] = current[key];
  }
  return out;
}

// --- Баннер на главной ---------------------------------------------------------------

/**
 * Ключ скрытия баннера: розыгрыш + статус. Закрытый баннер активного розыгрыша
 * вернётся, когда номера присвоят (`frozen`) — это новое событие для участника.
 */
export function raffleBannerDismissKey(id: number, status: string): string {
  return `${id}:${status}`;
}

export const RAFFLE_BANNER_DISMISSED_STORAGE = 'raffle_banner_dismissed';
/** Держим только последние ключи — список не растёт бесконечно. */
export const RAFFLE_BANNER_DISMISSED_LIMIT = 20;

// --- Публичный список номеров ---------------------------------------------------------

/** Строка, от которой сервер считает `snapshot_hash`: `n:code` по возрастанию номера, через \n. */
export function numbersHashInput(items: { live_number: number; public_code: string }[]): string {
  return [...items]
    .sort((a, b) => a.live_number - b.live_number)
    .map((item) => `${item.live_number}:${item.public_code}`)
    .join('\n');
}

/**
 * Пересчёт контрольной суммы списка в браузере. null — проверить нельзя
 * (нет WebCrypto: небезопасный контекст или старый WebView).
 */
export async function verifyNumbersHash(
  items: { live_number: number; public_code: string }[],
  expected: string | null | undefined,
): Promise<boolean | null> {
  if (!expected) return null;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  try {
    const digest = await subtle.digest(
      'SHA-256',
      new TextEncoder().encode(numbersHashInput(items)),
    );
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    return hex === expected.toLowerCase();
  } catch {
    return null;
  }
}

// --- Завершение и лимит билетов -------------------------------------------------------

/** Итог `complete`: перенесено/сгорело и отдельно — сгоревшие сверх лимита цели. */
export function completionMessage(
  result: { moved: number; burned: number; burned_over_cap?: number },
  t: TFunction,
): string {
  const overCap = result.burned_over_cap ?? 0;
  const base = t('admin.raffles.completed', { moved: result.moved, burned: result.burned });
  return overCap > 0 ? `${base} ${t('admin.raffles.completedOverCap', { count: overCap })}` : base;
}

/** Начисление при исчерпанном лимите: платёж учтён (`active`, порог есть), билетов 0. */
export function isCapReachedAward(award: {
  status: string;
  tickets_count: number;
  threshold_min_kopeks: number | null;
}): boolean {
  return (
    award.status === 'active' && award.tickets_count === 0 && award.threshold_min_kopeks != null
  );
}
