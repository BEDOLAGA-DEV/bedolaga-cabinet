import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type RaffleStatus } from '@/api/raffles';
import { PermissionGate } from '@/components/auth/PermissionGate';
import { ChevronRightIcon, HistoryIcon, PlusIcon } from '@/components/icons';
import { RaffleStatusBadge } from '@/components/raffles/admin/RaffleAdminHeader';
import { CARD, EmptyState, LoadError, PageHeader, Pager } from '@/components/raffles/admin/ui';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/raffle';

const STATUSES: RaffleStatus[] = ['draft', 'active', 'frozen', 'completed', 'cancelled'];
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
    <div className="animate-fade-in space-y-6">
      <PageHeader
        title={t('admin.raffles.title')}
        subtitle={t('admin.raffles.subtitle')}
        backTo="/admin"
        actions={
          <>
            <Link to="/admin/raffles/history" className="btn-secondary">
              <HistoryIcon className="h-4 w-4" /> {t('admin.raffles.history')}
            </Link>
            <PermissionGate permission="raffle:edit">
              <Link to="/admin/raffles/create" className="btn-primary">
                <PlusIcon className="h-4 w-4" /> {t('admin.raffles.createShort')}
              </Link>
            </PermissionGate>
          </>
        }
      />

      {/* Пока розыгрышей нет вовсе, фильтровать нечего. */}
      {(status !== '' || (data && data.total > 0)) && (
        <select
          className="input sm:w-64"
          aria-label={t('admin.raffles.filter')}
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as RaffleStatus | '');
            setPage(1);
          }}
        >
          <option value="">{t('admin.tickets.allStatuses')}</option>
          {STATUSES.map((value) => (
            <option key={value} value={value}>
              {t(`raffle.status.${value}`)}
            </option>
          ))}
        </select>
      )}

      {isLoading && (
        <SkeletonGroup className="space-y-3">
          <Skeleton variant="card" count={3} className="h-20" />
        </SkeletonGroup>
      )}
      {isError && <LoadError onRetry={() => refetch()} />}
      {data && data.items.length === 0 && (
        <EmptyState>{t(status ? 'admin.raffles.emptyFilter' : 'admin.raffles.empty')}</EmptyState>
      )}
      <div className="space-y-3">
        {data?.items.map((raffle) => (
          <Link
            key={raffle.id}
            to={`/admin/raffles/${raffle.id}`}
            className={cn(CARD, 'flex items-center gap-3 transition-colors hover:border-dark-600')}
          >
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 break-words font-medium text-dark-100">
                  {raffle.title}
                </span>
                <RaffleStatusBadge status={raffle.status} published={raffle.is_published} />
                {(raffle.needs_redraw_count ?? 0) > 0 && (
                  <span className="rounded bg-error-500/15 px-2 py-0.5 text-xs text-error-400">
                    {t('admin.raffles.needsRedraw', { count: raffle.needs_redraw_count })}
                  </span>
                )}
              </div>
              <div className="text-sm text-dark-400">
                {t('admin.raffles.period', {
                  from: formatDateTime(raffle.accrual_starts_at, i18n.language),
                  to: formatDateTime(raffle.accrual_ends_at, i18n.language),
                })}
              </div>
              <div className="text-sm text-dark-400">
                {t('raffle.drawAt', { date: formatDateTime(raffle.draw_at, i18n.language) })}
              </div>
              <div className="text-sm text-dark-300">
                {t('admin.raffles.listCounters', {
                  participants: raffle.participants_count ?? 0,
                  tickets: raffle.tickets_total ?? 0,
                })}
              </div>
            </div>
            <ChevronRightIcon className="h-5 w-5 shrink-0 text-dark-400" />
          </Link>
        ))}
      </div>
      <Pager page={page} pages={pages} onPage={setPage} />
    </div>
  );
}
