import type { TFunction } from 'i18next';

/**
 * Подпись срока на языке интерфейса: «1 месяц», «3 месяца», «12 месяцев», «7 дней».
 * Бэкенд присылает свою подпись (label) на языке бота — в кабинете её не
 * показываем, считаем из дней/месяцев по ключам локали.
 */
export function periodLabel(
  t: TFunction,
  period: { days?: number | null; period_days?: number | null; months?: number | null },
): string {
  const days = period.days ?? period.period_days ?? 0;
  const months = period.months || (days >= 28 && days % 30 === 0 ? days / 30 : 0);
  if (months > 0) return t('subscription.periodMonths', { count: months });
  return t('subscription.days', { count: days });
}
