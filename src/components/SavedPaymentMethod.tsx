import { useTranslation } from 'react-i18next';
import type { SavedCard } from '@/types';
import { CardIcon } from './icons';

const brands = new Map([
  ['sbp', 'СБП'],
  ['sberbank', 'SberPay'],
  ['alfa_pay', 'Alfa Pay'],
  ['tinkoff_bank', 'T-Pay'],
  ['yoo_money', 'ЮMoney'],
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
  const brand = brands.get(method.method_type);
  if (brand) return method.title ? `${brand} · ${method.title}` : brand;
  if (method.method_type === 'bank_card' && method.card_last4)
    return t('balance.savedCardMasked', { last4: method.card_last4 });
  return method.title || t('balance.savedCards.card');
}
