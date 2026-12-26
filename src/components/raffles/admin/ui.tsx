import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AdminBackButton } from '@/components/admin/AdminBackButton';
import { cn } from '@/lib/utils';

/** Карточка раздела — та же, что у купонов и промокодов. */
export const CARD = 'rounded-xl border border-dark-700 bg-dark-800/50 p-4';

/** Шапка страницы: назад, заголовок с пояснением и кнопки; на телефоне кнопки — под заголовком. */
export function PageHeader({
  title,
  subtitle,
  backTo,
  actions,
}: {
  title: string;
  subtitle?: string;
  backTo: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <AdminBackButton to={backTo} />
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-dark-100">{title}</h1>
          {subtitle && <p className="text-sm text-dark-400">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex gap-3 [&>*]:flex-1 sm:[&>*]:flex-none">{actions}</div>}
    </div>
  );
}

export function Section({
  title,
  aside,
  children,
}: {
  title?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={cn(CARD, 'space-y-4 sm:p-6')}>
      {(title || aside) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-lg font-semibold text-dark-100">{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

/** Подпись, поле и пояснение под ним. */
export function Field({
  label,
  hint,
  group,
  className,
  children,
}: {
  label: string;
  hint?: string;
  /** Внутри несколько контролов: `<label>` отдавал бы любой клик первому из них. */
  group?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const Tag = group ? 'div' : 'label';
  return (
    <Tag
      className={cn('block min-w-0', className)}
      {...(group && { role: 'group', 'aria-label': label })}
    >
      <span className="mb-1.5 block text-sm font-medium text-dark-300">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-dark-500">{hint}</span>}
    </Tag>
  );
}

/** Строка «подпись — переключатель». */
export function SwitchRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="min-w-0">
        <span className="block text-sm font-medium text-dark-300">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-dark-500">{hint}</span>}
      </span>
      {children}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="py-12 text-center">
      <p className="text-dark-400">{children}</p>
    </div>
  );
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="space-y-3 py-12 text-center">
      <p className="text-error-400">{t('admin.raffles.loadFailed')}</p>
      <button type="button" className="btn-secondary" onClick={onRetry}>
        {t('common.retry')}
      </button>
    </div>
  );
}

export function Message({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <div
      role={ok ? 'status' : 'alert'}
      className={cn(
        'rounded-xl border p-4 text-sm',
        ok
          ? 'border-success-500/30 bg-success-500/10 text-success-400'
          : 'border-error-500/30 bg-error-500/10 text-error-400',
      )}
    >
      {children}
    </div>
  );
}

export function Pager({
  page,
  pages,
  onPage,
}: {
  page: number;
  pages: number;
  onPage: (page: number) => void;
}) {
  const { t } = useTranslation();
  if (pages <= 1) return null;
  return (
    <div className="flex items-center gap-3 text-sm text-dark-500">
      <button
        type="button"
        className="btn-secondary flex-1"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        {t('common.back')}
      </button>
      <span className="flex-1 text-center tabular-nums">
        {page} / {pages}
      </span>
      <button
        type="button"
        className="btn-secondary flex-1"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
      >
        {t('common.next')}
      </button>
    </div>
  );
}
