import type { ApplyPromoDiscount } from '@/hooks/usePromoDiscount';
import type { TariffPeriod } from '../../../types';

/**
 * «От N ₽/мес» на витрине: самая низкая цена за месяц среди сроков тарифа,
 * со скидками. Если выгоднее всего год — это годовая сумма / 12, и т. д.
 * `original` — та же величина без скидки (для зачёркнутой цены), если выше.
 */
export function cheapestPerMonth(
  periods: Pick<TariffPeriod, 'days' | 'months' | 'price_kopeks' | 'original_price_kopeks'>[],
  applyPromoDiscount: ApplyPromoDiscount,
): { price: number; original: number | null } | null {
  let best: { price: number; original: number | null } | null = null;
  for (const period of periods) {
    const months = period.months || Math.max(1, Math.round((period.days || 30) / 30));
    const promo = applyPromoDiscount(period.price_kopeks || 0, period.original_price_kopeks);
    const price = Math.round(promo.price / months);
    if (best == null || price < best.price) {
      const original =
        promo.original && promo.original > promo.price ? Math.round(promo.original / months) : null;
      best = { price, original };
    }
  }
  return best;
}
