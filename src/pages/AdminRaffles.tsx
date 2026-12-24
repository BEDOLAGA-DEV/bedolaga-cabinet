import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type RaffleStatus } from '@/api/raffles';
import { AdminBackButton } from '@/components/admin/AdminBackButton';
import { PermissionGate } from '@/components/auth/PermissionGate';
import { ChevronRightIcon, HistoryIcon, PlusIcon } from '@/components/icons';
import { RaffleStatusBadge } from '@/components/raffles/admin/RaffleAdminHeader';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/raffle';

const FILTERS: (RaffleStatus | '')[] = ['', 'draft', 'active', 'frozen', 'completed', 'cancelled'];
const LIMIT = 50;

export default function AdminRaffles() {
  const { t, i18n } = useTranslation();
  const [status, setStatus] = useState<RaffleStatus | ''>('');
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-raffles', status, page],
    queryFn: () => adminRafflesApi.list({ status: status || undefined, page, limit: LIMIT }),
    placeholderData: keepPreviousData,
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <AdminBackButton />
          <h1 className="text-xl font-bold text-dark-100">{t('admin.raffles.title')}</h1>
        </div>
        <div className="flex gap-2">
          <Link to="/admin/raffles/history" className="btn-secondary">
            <HistoryIcon className="h-4 w-4" /> {t('admin.raffles.history')}
          </Link>
          <PermissionGate permission="raffle:edit">
            <Link to="/admin/raffles/create" className="btn-primary">
              <PlusIcon className="h-4 w-4" /> {t('admin.raffles.create')}
            </Link>
          </PermissionGate>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto">
        {FILTERS.map((value) => (
          <button
            key={value || 'all'}
            type="button"
            onClick={() => {
              setStatus(value);
              setPage(1);
            }}
            className={cn(
              'whitespace-nowrap rounded-xl px-3 py-1.5 text-sm',
              status === value ? 'bg-accent-500 text-on-accent' : 'bg-dark-800 text-dark-300',
            )}
          >
            {value ? t(`raffle.status.${value}`) : t('common.all')}
          </button>
        ))}
      </div>

      {isLoading && (
        <SkeletonGroup className="space-y-3">
          <Skeleton variant="card" count={3} className="h-20" />
        </SkeletonGroup>
      )}
      {isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p className="text-error-400">{t('admin.raffles.loadFailed')}</p>
          <button type="button" className="btn-secondary" onClick={() => refetch()}>
            {t('common.retry')}
          </button>
        </div>
      )}
      {data && data.items.length === 0 && (
        <p className="text-dark-400">{t('admin.raffles.empty')}</p>
      )}
      <div className="space-y-2">
        {data?.items.map((raffle) => (
          <Link
            key={raffle.id}
            to={`/admin/raffles/${raffle.id}`}
            className="flex items-center gap-3 rounded-2xl border border-dark-700 bg-dark-800/40 p-4 hover:border-dark-500"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-dark-50">{raffle.title}</span>
                <RaffleStatusBadge status={raffle.status} published={raffle.is_published} />
                {(raffle.needs_redraw_count ?? 0) > 0 && (
                  <span className="rounded-full bg-error-500/15 px-2 py-0.5 text-xs text-error-400">
                    {t('admin.raffles.needsRedraw', { count: raffle.needs_redraw_count })}
                  </span>
                )}
              </div>
              <div className="text-xs text-dark-400">
                {t('admin.raffles.period', {
                  from: formatDateTime(raffle.accrual_starts_at, i18n.language),
                  to: formatDateTime(raffle.accrual_ends_at, i18n.language),
                })}
                {' · '}
                {t('raffle.drawAt', { date: formatDateTime(raffle.draw_at, i18n.language) })}
              </div>
              <div className="text-xs text-dark-300">
                {t('admin.raffles.listCounters', {
                  participants: raffle.participants_count ?? 0,
                  tickets: raffle.tickets_total ?? 0,
                })}
              </div>
            </div>
            <ChevronRightIcon className="h-5 w-5 text-dark-400" />
          </Link>
        ))}
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            className="btn-secondary"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            {t('common.back')}
          </button>
          <span className="text-sm text-dark-300">
            {page} / {pages}
          </span>
          <button
            type="button"
            className="btn-secondary"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            {t('common.next')}
          </button>
        </div>
      )}
    </div>
  );
}
