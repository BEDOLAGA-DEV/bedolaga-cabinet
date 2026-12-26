/**
 * Shared button styling for connection blocks. The config-driven blocks
 * (BlockButtons) and the Happ TV quick-connect both render through this so the
 * latter adapts to exactly the same visual language as the styles coming from
 * the subscription-page config — no divergent one-off button styles.
 *
 * Иерархия по типу кнопки из конфига: subscriptionLink — главная белая
 * (`mainButtonClass`), external — стеклянная второстепенная (`blockButtonClass`),
 * copyButton — тихая строка (`quietRowClass`). Цвета — в brand.css из токенов.
 */
export function blockButtonClass(variant: 'light' | 'subtle', _isLight?: boolean): string {
  if (variant === 'light') {
    return 'bc-btn-glass inline-flex min-h-11 py-2 items-center justify-center gap-2 rounded-full px-5 text-sm font-medium transition-colors';
  }
  return 'inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium text-dark-300 transition-colors hover:text-dark-100';
}

export const mainButtonClass =
  'bc-btn-main inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold transition-colors active:scale-[0.99]';

export const quietRowClass =
  'bc-row-quiet flex h-12 w-full items-center justify-center gap-2.5 rounded-full px-4 text-sm font-medium transition-colors';
