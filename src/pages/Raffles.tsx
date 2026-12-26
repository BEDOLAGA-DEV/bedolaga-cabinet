import { useQuery } from '@tanstack/react-query';
import { Link, Navigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { rafflesApi } from '@/api/raffles';
import { resolveNewsMediaUrl } from '@/api/newsMedia';
import { ChevronRightIcon, TicketIcon } from '@/components/icons';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime } from '@/utils/raffle';

export default function Raffles() {
  const { t, i18n } = useTranslation();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['raffles'],
    queryFn: rafflesApi.list,
  });

  if (isLoading) return <Skeleton variant="card" count={2} className="h-40" />;
  if (isError) {
    return (
      <div role="alert" className="card space-y-3 border-error-500/20 bg-error-500/10">
        <p className="text-error-400">{t('raffle.loadFailed')}</p>
        <button type="button" className="btn-secondary" onClick={() => refetch()}>
          {t('common.retry')}
        </button>
      </div>
    );
  }
  const items = data ?? [];
  // Один розыгрыш — сразу его страница, без промежуточного списка.
  if (items.length === 1) return <Navigate to={`/raffles/${items[0].id}`} replace />;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-accent-400"
          style={{ background: 'var(--bc-chip)' }}
        >
          <TicketIcon className="h-5 w-5" />
        </span>
        <h1 className="min-w-0 break-words text-2xl font-bold tracking-[-0.02em] text-dark-50 sm:text-3xl">
          {t('raffle.title')}
        </h1>
      </div>
      {items.length === 0 ? (
        <div className="bc-card rounded-3xl border p-6 text-center text-sm text-dark-400">
          {t('raffle.empty')}
        </div>
      ) : (
        <div className="bc-tariff-list">
          {items.map((raffle) => (
            <Link
              key={raffle.id}
              to={`/raffles/${raffle.id}`}
              className="bc-tariff-row group flex flex-wrap items-center gap-3.5 sm:flex-nowrap"
            >
              {raffle.banner_url ? (
                <img
                  src={resolveNewsMediaUrl(raffle.banner_url, true)}
                  alt=""
                  className="h-14 w-20 shrink-0 rounded-2xl object-cover sm:h-16 sm:w-24"
                />
              ) : (
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-accent-400"
                  style={{ background: 'var(--bc-chip)' }}
                >
                  <TicketIcon className="h-5 w-5" />
                </span>
              )}
              <div className="min-w-0 flex-1 basis-[10em]">
                <div className="font-semibold leading-snug text-dark-50 [overflow-wrap:anywhere]">
                  {raffle.title}
                </div>
                <div className="mt-0.5 text-sm text-dark-400">
                  {t('raffle.drawAt', { date: formatDateTime(raffle.draw_at, i18n.language) })}
                </div>
                <div className="mt-0.5 text-sm tabular-nums text-dark-300">
                  {t('raffle.myTicketsCount', { count: raffle.my_tickets.total })}
                </div>
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-2">
                <span
                  className="rounded-full px-2.5 py-0.5 text-xs font-medium text-dark-200"
                  style={{ background: 'var(--bc-chip)' }}
                >
                  {t(`raffle.status.${raffle.status}`)}
                </span>
                <ChevronRightIcon className="h-5 w-5 text-dark-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-dark-100" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
