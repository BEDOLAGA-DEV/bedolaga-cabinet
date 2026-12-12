// @vitest-environment jsdom
import { cleanup, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Витрина тарифов с активным промокодом: цена «от» за месяц, зачёркнутая и
 * проценты в сроках считаются уже со скидкой промокода (поверх скидки группы).
 */
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: unknown) => (typeof fallback === 'string' ? fallback : key),
    i18n: { language: 'ru', changeLanguage: () => Promise.resolve() },
  }),
  Trans: ({ children }: { children?: unknown }) => children ?? null,
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

const promo = { percent: 0 };
vi.mock('@/api/promo', () => ({
  promoApi: {
    getActiveDiscount: () =>
      Promise.resolve(promo.percent ? { is_active: true, discount_percent: promo.percent } : null),
  },
}));

afterEach(cleanup);

const tariff = {
  id: 1,
  name: 'Про',
  periods: [
    { days: 30, months: 1, label: '', price_kopeks: 40000, original_price_kopeks: null },
    // скидка группы на год: 4800 → 3600
    { days: 360, months: 12, label: '', price_kopeks: 360000, original_price_kopeks: 480000 },
  ],
} as never;

const digits = (el: Element | null) => (el?.textContent ?? '').replace(/\D/g, '');

describe('витрина тарифов и промокод', () => {
  it('без промокода: от 300/мес (год), зачёркнуто 400 (год до скидки группы)', async () => {
    promo.percent = 0;
    const { render, cardFor } = await import('./tariffGridHarness');
    render([tariff]);
    const row = cardFor('Про');
    expect(row.textContent).toMatch(/300[,.]00/);
    expect(digits(row.querySelector('.line-through'))).toBe('40000');
  });

  it('промокод 10 %: от 270/мес, процент года суммарный (−32 %), месяц −10 %', async () => {
    promo.percent = 10;
    const { render, cardFor } = await import('./tariffGridHarness');
    render([tariff]);
    const row = cardFor('Про');
    await vi.waitFor(() => expect(row.textContent).toMatch(/270[,.]00/));
    expect(digits(row.querySelector('.line-through'))).toBe('40000');
    fireEvent.click(row);
    expect(row.textContent).toContain('−32%');
    expect(row.textContent).toContain('−10%');
    // итоговые суммы сроков: 360 и 3240
    expect(row.textContent).toMatch(/360[,.]00/);
    expect(row.textContent).toMatch(/3\D?240[,.]00/);
  });
});
