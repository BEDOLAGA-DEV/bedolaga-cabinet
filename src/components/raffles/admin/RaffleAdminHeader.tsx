import { NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { RaffleStatus } from '@/api/raffles';
import { AdminBackButton } from '@/components/admin/AdminBackButton';
import { PermissionGate } from '@/components/auth/PermissionGate';
import { BroadcastIcon } from '@/components/icons';
import { cn } from '@/lib/utils';

export const RAFFLE_STATUS_TONE: Record<RaffleStatus, string> = {
  draft: 'bg-dark-500/20 text-dark-300',
  active: 'bg-success-500/15 text-success-400',
  frozen: 'bg-accent-500/15 text-accent-400',
  completed: 'bg-dark-500/20 text-dark-200',
  cancelled: 'bg-error-500/15 text-error-400',
};

export function RaffleStatusBadge({
  status,
  published,
}: {
  status: RaffleStatus;
  published?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span
        className={cn('rounded-full px-2 py-0.5 text-xs font-medium', RAFFLE_STATUS_TONE[status])}
      >
        {t(`raffle.status.${status}`)}
      </span>
      {published != null && (
        <span
          className={cn(
            'rounded-full px-2 py-0.5 text-xs',
            published ? 'bg-accent-500/15 text-accent-400' : 'bg-dark-500/20 text-dark-400',
          )}
        >
          {t(published ? 'admin.raffles.published' : 'admin.raffles.unpublished')}
        </span>
      )}
    </span>
  );
}

const TABS = [
  { suffix: '', key: 'settings' },
  { suffix: '/stats', key: 'stats' },
  { suffix: '/participants', key: 'participants' },
  { suffix: '/accruals', key: 'accruals' },
  { suffix: '/draw', key: 'draw' },
] as const;

interface Props {
  raffleId: number;
  title?: string;
  status?: RaffleStatus;
  published?: boolean;
}

/** Шапка страниц розыгрыша: назад к списку, статус, разделы и кнопка эфирной панели. */
export function RaffleAdminHeader({ raffleId, title, status, published }: Props) {
  const { t } = useTranslation();
  const base = `/admin/raffles/${raffleId}`;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <AdminBackButton to="/admin/raffles" />
          <h1 className="truncate text-xl font-bold text-dark-100">{title ?? `#${raffleId}`}</h1>
          {status && <RaffleStatusBadge status={status} published={published} />}
        </div>
        <PermissionGate permission="raffle:draw">
          <a href={`${base}/live`} target="_blank" rel="noopener" className="btn-primary">
            <BroadcastIcon className="h-4 w-4" /> {t('admin.raffles.openLive')}
          </a>
        </PermissionGate>
      </div>
      <nav className="flex gap-1 overflow-x-auto" aria-label={t('admin.raffles.sections')}>
        {TABS.map((tab) => (
          <NavLink
            key={tab.key}
            to={`${base}${tab.suffix}`}
            end
            className={({ isActive }) =>
              cn(
                'whitespace-nowrap rounded-xl px-3 py-1.5 text-sm',
                isActive
                  ? 'bg-accent-500 text-on-accent'
                  : 'bg-dark-800 text-dark-300 hover:text-dark-100',
              )
            }
          >
            {t(`admin.raffles.tabs.${tab.key}`)}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
