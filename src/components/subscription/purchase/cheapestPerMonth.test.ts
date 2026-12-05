import { describe, expect, it } from 'vitest';
import { combinePromoDiscount } from '@/hooks/usePromoDiscount';
import { cheapestPerMonth } from './cheapestPerMonth';

/**
 * «От N ₽/мес» на витрине тарифов: самая низкая цена за месяц среди сроков,
 * с учётом всех скидок — группы (уже в серверной цене, original_price —
 * до неё) и активного промокода (накладывает кабинет). Те же правила, что у
 * шага оплаты: функция скидок общая (combinePromoDiscount).
 */
const withPromo = (percent: number) => (price: number, original?: number | null) =>
  combinePromoDiscount(price, original, percent);

const period = (days: number, months: number, price: number, original?: number) => ({
  days,
  months,
  price_kopeks: price,
  original_price_kopeks: original,
});

describe('цена «от» за месяц', () => {
  it('берёт самый выгодный срок: год дешевле месяца — годовая сумма / 12', () => {
    const r = cheapestPerMonth(
      [period(30, 1, 39000), period(90, 3, 105300), period(360, 12, 351000)],
      withPromo(0),
    );
    expect(r).toEqual({ price: 29250, original: null });
  });

  it('скидка группы: зачёркнутая — цена до скидки того же срока, за месяц', () => {
    const r = cheapestPerMonth(
      [period(30, 1, 39000, 39000), period(360, 12, 351000, 468000)],
      withPromo(0),
    );
    expect(r).toEqual({ price: 29250, original: 39000 });
  });

  it('промокод накладывается на каждый срок, без скидки группы', () => {
    const r = cheapestPerMonth([period(30, 1, 40000), period(90, 3, 108000)], withPromo(10));
    // 108000 − 10 % = 97200 → 32400/мес; зачёркнутая — без промокода 36000.
    expect(r).toEqual({ price: 32400, original: 36000 });
  });

  it('промокод и скидка группы вместе: промокод поверх цены группы', () => {
    const r = cheapestPerMonth([period(360, 12, 351000, 468000)], withPromo(20));
    // 351000 − 20 % = 280800 → 23400/мес; зачёркнутая — до всех скидок 39000.
    expect(r).toEqual({ price: 23400, original: 39000 });
  });

  it('промокод может поменять, какой срок самый выгодный, — считаем после скидок', () => {
    const r = cheapestPerMonth(
      [period(30, 1, 30000), period(360, 12, 348000, 348000)],
      (price, original) =>
        // промокод только на месячный (иллюстрация: считаем по итоговым ценам)
        price === 30000
          ? combinePromoDiscount(price, original, 50)
          : combinePromoDiscount(price, original, 0),
    );
    expect(r?.price).toBe(15000);
  });

  it('без months считает месяцы из дней', () => {
    const r = cheapestPerMonth(
      [{ days: 180, months: 0, price_kopeks: 120000, original_price_kopeks: undefined }],
      withPromo(0),
    );
    expect(r?.price).toBe(20000);
  });

  it('нет сроков — нет цены', () => {
    expect(cheapestPerMonth([], withPromo(10))).toBeNull();
  });
});
