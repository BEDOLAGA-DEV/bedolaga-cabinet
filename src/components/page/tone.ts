/**
 * Цвета состояний и кнопки — общие для главной и подстраниц.
 *
 * Классы палитр строками целиком — Tailwind видит только литералы.
 * Палитры берутся из админки (Тема): акцент, success, warning, error. В светлой
 * теме 300/400 ремапятся на тёмные шейды в globals.css, контраст держится сам.
 */
export type Tone = 'accent' | 'success' | 'warning' | 'error';

export const TONE: Record<
  Tone,
  {
    hero: string;
    label: string;
    dot: string;
    primary: string;
    secondary: string;
    bar: string;
    chip: string;
  }
> = {
  accent: {
    hero: 'border-accent-500/30 bg-accent-500/[0.08]',
    label: 'text-accent-400',
    dot: 'bg-accent-500',
    primary: 'bg-accent-500 text-on-accent hover:bg-accent-600',
    secondary: 'bg-accent-500/15 text-accent-400 hover:bg-accent-500/25',
    bar: 'bg-accent-500',
    chip: 'bg-accent-500/15 text-accent-400',
  },
  success: {
    hero: 'border-success-500/30 bg-success-500/[0.06]',
    label: 'text-success-400',
    dot: 'bg-success-500',
    primary: 'bg-success-500 text-on-success hover:bg-success-600',
    secondary: 'bg-success-500/15 text-success-400 hover:bg-success-500/25',
    bar: 'bg-success-500',
    chip: 'bg-success-500/15 text-success-400',
  },
  warning: {
    hero: 'border-warning-500/40 bg-warning-500/[0.08]',
    label: 'text-warning-400',
    dot: 'bg-warning-500',
    primary: 'bg-warning-500 text-on-warning hover:bg-warning-600',
    secondary: 'bg-warning-500/15 text-warning-400 hover:bg-warning-500/25',
    bar: 'bg-warning-500',
    chip: 'bg-warning-500/15 text-warning-400',
  },
  error: {
    hero: 'border-error-500/40 bg-error-500/[0.08]',
    label: 'text-error-400',
    dot: 'bg-error-500',
    primary: 'bg-error-500 text-on-error hover:bg-error-600',
    secondary: 'bg-error-500/15 text-error-400 hover:bg-error-500/25',
    bar: 'bg-error-500',
    chip: 'bg-error-500/15 text-error-400',
  },
};

/** Нейтральная плашка иконки и нейтральная вторичная кнопка. */
export const NEUTRAL_CHIP = 'bg-dark-700/60 text-dark-300';
// Полупрозрачная светлая заливка + тонкая рамка: видна на любом фоне плитки
// (на тонированной плитке статуса сплошной dark-800 сливался с фоном).
export const NEUTRAL_BUTTON =
  'bg-dark-50/[0.08] text-dark-50 ring-1 ring-inset ring-dark-50/[0.14] hover:bg-dark-50/[0.14]';

// Без whitespace-nowrap: при увеличенном системном шрифте длинная подпись
// переносится на вторую строку внутри капсулы, а не вылезает за края кнопки.
export const BUTTON_BASE =
  'inline-flex min-h-12 grow items-center justify-center gap-2 rounded-2xl px-5 py-2.5 text-center text-[15px] font-semibold leading-tight transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/60 focus-visible:ring-offset-2 focus-visible:ring-offset-dark-950 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 [&>svg]:h-[18px] [&>svg]:w-[18px]';
