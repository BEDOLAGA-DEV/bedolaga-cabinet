import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi } from '@/api/raffles';
import { RaffleStatusBadge } from '@/components/raffles/admin/RaffleAdminHeader';
import { CARD, EmptyState, LoadError, PageHeader, Pager } from '@/components/raffles/admin/ui';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/raffle';

const LIMIT = 20;

export default function AdminRaffleHistory() {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-raffles', 'history', page],
    queryFn: () => adminRafflesApi.history(page, LIMIT),
    placeholderData: keepPreviousData,
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;

  return (
    <div className="animate-fade-in space-y-6">
      <PageHeader
        title={t('admin.raffles.history')}
        subtitle={t('admin.raffles.historySubtitle')}
        backTo="/admin/raffles"
      />
      {isLoading && (
        <SkeletonGroup className="space-y-3">
          <Skeleton variant="card" count={3} className="h-28" />
        </SkeletonGroup>
      )}
      {isError && <LoadError onRetry={() => refetch()} />}
      {data && data.items.length === 0 && (
        <EmptyState>{t('admin.raffles.historyEmpty')}</EmptyState>
      )}
      <div className="space-y-3">
        {data?.items.map((raffle) => (
          <section key={raffle.id} className={cn(CARD, 'space-y-3')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link
                to={`/admin/raffles/${raffle.id}/draw`}
                className="font-medium text-dark-100 hover:text-accent-400"
              >
                {raffle.title}
              </Link>
              <RaffleStatusBadge status={raffle.status} />
            </div>
            <div className="text-sm text-dark-400">
              {t('raffle.drawAt', { date: formatDateTime(raffle.draw_at, i18n.language) })}
              {raffle.frozen_entries_count != null &&
                ` · ${t('admin.raffles.entries', { count: raffle.frozen_entries_count })}`}
            </div>
            {raffle.snapshot_hash && (
              <code className="block break-all text-xs text-dark-400">{raffle.snapshot_hash}</code>
            )}
            {raffle.winners.length > 0 ? (
              <table className="w-full text-sm">
                <thead className="text-dark-400">
                  <tr>
                    <th className="py-1 text-start font-medium">
                      {t('admin.raffles.winners.prize')}
                    </th>
                    <th className="py-1 text-start font-medium">
                      {t('admin.raffles.winners.number')}
                    </th>
                    <th className="py-1 text-start font-medium">
                      {t('admin.raffles.winners.handover')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {raffle.winners.map((w) => (
                    <tr key={w.id} className="border-t border-dark-700">
                      <td className="py-1 text-dark-100">
                        {w.prize_title ?? `#${w.prize_id}`} · {w.slot_no}
                      </td>
                      <td className="py-1 font-semibold tabular-nums text-dark-50">
                        {w.live_number}
                      </td>
                      <td className="py-1 text-dark-300">
                        {t(`admin.raffles.handoverStatus.${w.handover_status}`)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-dark-400">{t('admin.raffles.winners.none')}</p>
            )}
          </section>
        ))}
      </div>
      <Pager page={page} pages={pages} onPage={setPage} />
    </div>
  );
}
