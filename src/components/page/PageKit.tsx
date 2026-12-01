import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { Link } from 'react-router';

import { ChevronRightIcon } from '@/components/icons';
import { WebBackButton } from '@/components/WebBackButton';
import { BUTTON_BASE, NEUTRAL_BUTTON, NEUTRAL_CHIP, TONE, type Tone } from './tone';

/**
 * Детали подстраниц в языке главной: шапка, плитка статуса с крупным числом,
 * кнопки, секции, строки списков. Страницы собираются из них, чтобы шрифты,
 * радиусы и цвета совпадали везде, а не подбирались в каждом файле заново.
 */

export function PageHeader({
  title,
  back,
  aside,
}: {
  title: ReactNode;
  /** Куда ведёт «Назад» в браузере; в Telegram кнопка своя. */
  back?: string;
  aside?: ReactNode;
}) {
  return (
    <div className="flex min-h-11 items-center gap-3">
      {back && <WebBackButton to={back} />}
      <h1 className="min-w-0 flex-1 truncate text-[22px] font-extrabold tracking-[-0.02em] text-dark-50 sm:text-[28px]">
        {title}
      </h1>
      {aside}
    </div>
  );
}

/** Плитка статуса: точка с подписью, крупное число, строка пояснения, кнопки. */
export function HeroCard({
  tone = 'accent',
  status,
  statusTone,
  meta,
  big,
  sub,
  children,
  label,
  dots,
}: {
  tone?: Tone;
  /** Точки-дни под строкой статуса (components/brand/DayDots). */
  dots?: ReactNode;
  status: ReactNode;
  /** Цвет точки и подписи, если отличается от тона плитки (активна — зелёная). */
  statusTone?: Tone;
  /** Серый хвост после статуса: название тарифа и т. п. */
  meta?: ReactNode;
  big: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
  label?: string;
}) {
  // Зелёный «всё хорошо» в бренде — оранжевый, как на сайте и в макетах.
  const st = statusTone ?? tone;
  const s = TONE[st === 'success' ? 'accent' : st];
  return (
    // Плитка статуса — как на главной: тихая подложка с мягким светом в углу
    // (.bc-hero), цвет состояния — только у точки и подписи (и тонкой рамки,
    // когда что-то не так).
    <section
      aria-label={label}
      data-tone={tone}
      className={`bento-card bc-hero border ${tone === 'accent' || tone === 'success' ? '' : tone === 'warning' ? '!border-warning-500/25' : '!border-error-500/25'}`}
    >
      <div className="flex items-center justify-between gap-3 text-sm font-semibold">
        <span className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${s.dot}`} />
          <span className={`truncate ${s.label}`}>{status}</span>
        </span>
        {meta && <span className="min-w-0 truncate font-medium text-dark-300">{meta}</span>}
      </div>
      {dots && <div className="mt-5">{dots}</div>}
      <div
        className={`${dots ? 'mt-5' : 'mt-3'} break-words text-[40px] font-bold leading-none tracking-[-0.04em] text-dark-50 tabular-nums sm:text-5xl`}
      >
        {big}
      </div>
      {sub && <div className="mt-3 max-w-[60ch] text-[15px] leading-snug text-dark-300">{sub}</div>}
      {children}
    </section>
  );
}

/** Ряд кнопок плитки статуса. */
export function HeroActions({ children }: { children: ReactNode }) {
  return <div className="mt-5 flex flex-wrap gap-2">{children}</div>;
}

/**
 * main — белая основная (как на сайте: «Подключить»), primary — цветная по тону
 * (оранжевая «Продлить»), secondary и neutral — светлое стекло: на экране одна
 * яркая кнопка, остальные тихие.
 */
type ButtonKind = 'main' | 'primary' | 'secondary' | 'neutral';

/** Белая основная: цвета в styles/brand.css (.bc-btn-main), в светлой теме — акцент. */
const MAIN_BUTTON = 'bc-btn-main';

export function buttonClass(kind: ButtonKind, tone: Tone = 'accent', extra = '') {
  const look =
    kind === 'main'
      ? `${MAIN_BUTTON} flex-1`
      : kind === 'primary'
        ? // Зелёная основная выбивается из бренда — белая, как «Подключить».
          `${tone === 'success' ? MAIN_BUTTON : TONE[tone].primary} flex-1`
        : NEUTRAL_BUTTON;
  return `${BUTTON_BASE} !rounded-full ${look} ${extra}`;
}

export function ActionLink({
  to,
  kind = 'primary',
  tone = 'accent',
  className = '',
  ...rest
}: { to: string; kind?: ButtonKind; tone?: Tone } & Omit<
  ComponentPropsWithoutRef<typeof Link>,
  'to'
>) {
  return <Link to={to} className={buttonClass(kind, tone, className)} {...rest} />;
}

export function ActionButton({
  kind = 'primary',
  tone = 'accent',
  className = '',
  type = 'button',
  ...rest
}: { kind?: ButtonKind; tone?: Tone } & ComponentPropsWithoutRef<'button'>) {
  return <button type={type} className={buttonClass(kind, tone, className)} {...rest} />;
}

/** Плашка иконки 36×36 — как в плитках главной. */
export function IconChip({
  tone,
  children,
  size = 'md',
}: {
  tone?: Tone;
  children: ReactNode;
  size?: 'md' | 'lg';
}) {
  const box =
    size === 'lg' ? 'h-11 w-11 [&>svg]:h-6 [&>svg]:w-6' : 'h-9 w-9 [&>svg]:h-5 [&>svg]:w-5';
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-xl ${box} ${tone ? TONE[tone].chip : NEUTRAL_CHIP}`}
    >
      {children}
    </span>
  );
}

/** Карточка-раздел с заголовком и необязательным действием справа. */
export function Section({
  title,
  hint,
  action,
  children,
  className = '',
  id,
  tone,
}: {
  title?: ReactNode;
  hint?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
  id?: string;
  /** Цветная рамка для разделов-предупреждений. */
  tone?: Tone;
}) {
  return (
    <section
      id={id}
      className={`bento-card ${tone ? TONE[tone].hero : ''} ${id ? 'scroll-mt-24' : ''} ${className}`}
    >
      {(title || action) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h2 className="text-[17px] font-bold tracking-[-0.01em] text-dark-50">{title}</h2>
            )}
            {hint && <p className="mt-1 text-[13px] leading-snug text-dark-400">{hint}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Ссылка-действие в правом углу раздела. */
export function SectionLink({ children, ...rest }: ComponentPropsWithoutRef<'button'>) {
  return (
    <button
      type="button"
      className="text-[13px] font-semibold text-accent-400 transition-colors hover:text-accent-300 disabled:opacity-50"
      {...rest}
    >
      {children}
    </button>
  );
}

/**
 * Строка списка: значок, две строки текста, хвост справа. Кликабельна, если
 * передан to или onClick. Строки разделены линией, а не обёрнуты в карточки —
 * карточка в карточке читается как шум.
 */
export function ListRow({
  icon,
  iconTone,
  title,
  subtitle,
  trailing,
  to,
  onClick,
  disabled,
  chevron,
  className = '',
}: {
  icon?: ReactNode;
  iconTone?: Tone;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  to?: string;
  onClick?: () => void;
  disabled?: boolean;
  chevron?: boolean;
  className?: string;
}) {
  const inner = (
    <>
      {icon && <IconChip tone={iconTone}>{icon}</IconChip>}
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-dark-50 [overflow-wrap:anywhere]">
          {title}
        </span>
        {subtitle && (
          <span className="mt-0.5 block text-[13px] leading-snug text-dark-400 [overflow-wrap:anywhere]">
            {subtitle}
          </span>
        )}
      </span>
      {trailing && <span className="shrink-0 text-right">{trailing}</span>}
      {chevron && <ChevronRightIcon className="h-4 w-4 shrink-0 text-dark-500" />}
    </>
  );
  const base = `flex w-full items-center gap-3 py-3 text-left first:pt-0 last:pb-0 [&+&]:border-t [&+&]:border-dark-700/40 ${className}`;
  const interactive =
    'rounded-none transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/60 disabled:cursor-not-allowed disabled:opacity-50';
  if (to)
    return (
      <Link to={to} className={`${base} ${interactive}`}>
        {inner}
      </Link>
    );
  if (onClick)
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={`${base} ${interactive}`}
      >
        {inner}
      </button>
    );
  return <div className={base}>{inner}</div>;
}

/** Плитка с цифрой — как на главной, но без перехода. */
export function StatTile({
  icon,
  iconTone,
  label,
  value,
  note,
  children,
  to,
  onClick,
  valueClassName = 'text-dark-50',
  className = '',
}: {
  icon: ReactNode;
  iconTone?: Tone;
  label: ReactNode;
  value: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
  to?: string;
  onClick?: () => void;
  valueClassName?: string;
  className?: string;
}) {
  const body = (
    <>
      {/* Как маленькие плитки главной: тихий значок без плашки, крупное число. */}
      <span
        className={`mb-3 flex items-center gap-2 text-[13px] font-medium ${iconTone ? TONE[iconTone].label : 'text-dark-300'}`}
      >
        <span aria-hidden="true" className="flex shrink-0 [&>svg]:h-4 [&>svg]:w-4">
          {icon}
        </span>
        <span className="min-w-0 text-dark-300">{label}</span>
      </span>
      <span
        className={`mt-auto text-[28px] font-bold leading-tight tracking-[-0.035em] tabular-nums [overflow-wrap:anywhere] ${valueClassName}`}
      >
        {value}
      </span>
      {note && <span className="text-[13px] text-dark-400">{note}</span>}
      {children}
    </>
  );
  const cls = `flex h-full min-h-[120px] flex-col gap-1 text-left ${className}`;
  if (to)
    return (
      <Link
        to={to}
        className={`bento-card-hover ${cls} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/60`}
      >
        {body}
      </Link>
    );
  if (onClick)
    return (
      <button
        type="button"
        onClick={onClick}
        className={`bento-card-hover ${cls} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/60`}
      >
        {body}
      </button>
    );
  return <div className={`bento-card ${cls}`}>{body}</div>;
}

/** Заглушка пустого списка: значок и одна фраза. */
export function EmptyState({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 py-8 text-center">
      <IconChip size="lg">{icon}</IconChip>
      <p className="max-w-[40ch] text-[15px] text-dark-400">{children}</p>
    </div>
  );
}

/** Полоса заполнения: трафик, устройства. */
export function ProgressBar({ percent, tone = 'accent' }: { percent: number; tone?: Tone }) {
  const p = Math.min(100, Math.max(0, percent));
  return (
    <span className="block h-1.5 overflow-hidden rounded-full bg-dark-700/60" aria-hidden="true">
      <span
        className={`block h-full rounded-full transition-[width] duration-700 ease-out ${TONE[tone].bar}`}
        style={{ width: `${p}%` }}
      />
    </span>
  );
}

export { TONE, type Tone };
