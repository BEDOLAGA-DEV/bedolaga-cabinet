import { useTranslation } from 'react-i18next';
import type { SavedCard } from '@/types';
import { CardIcon } from './icons';

// Brand names that differ between languages are labelled through the locales.
const brands = new Map<string, { name?: string; key?: string }>([
  ['sbp', { key: 'balance.sbpLabel' }],
  ['sberbank', { name: 'SberPay' }],
  ['alfa_pay', { name: 'Alfa Pay' }],
  ['tinkoff_bank', { name: 'T-Pay' }],
  ['yoo_money', { key: 'balance.yooMoneyLabel' }],
]);

export function savedMethodChannel(kind: string) {
  if (kind === 'sbp') return 'sbp';
  if (kind === 'bank_card' || brands.has(kind)) return 'card';
  return undefined;
}

export function SavedMethodIcon({ method }: { method: SavedCard }) {
  const scheme = method.card_type?.toLowerCase();
  const asset = brands.has(method.method_type)
    ? method.method_type
    : method.method_type === 'bank_card' &&
        scheme &&
        ['visa', 'mastercard', 'maestro', 'mir'].includes(scheme)
      ? scheme
      : null;
  return asset ? (
    <img
      alt=""
      className="h-6 w-6 shrink-0 object-contain"
      src={`/payment-icons/${asset}.${asset === 'sbp' ? 'svg' : 'png'}`}
    />
  ) : (
    <CardIcon className="h-5 w-5 shrink-0 text-accent-400" />
  );
}

export function SavedMethodLabel({ method }: { method: SavedCard }) {
  const { t } = useTranslation();
  const entry = brands.get(method.method_type);
  const brand = entry?.key ? t(entry.key) : entry?.name;
  if (brand) return method.title ? `${brand} · ${method.title}` : brand;
  if (method.method_type === 'bank_card' && method.card_last4)
    return t('balance.savedCardMasked', { last4: method.card_last4 });
  return method.title || t('balance.savedCards.card');
}
