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
        <TicketIcon className="h-6 w-6 text-accent-400" />
        <h1 className="text-2xl font-bold text-dark-50 sm:text-3xl">{t('raffle.title')}</h1>
      </div>
      {items.length === 0 && <p className="text-dark-400">{t('raffle.empty')}</p>}
      <div className="space-y-3">
        {items.map((raffle) => (
          <Link
            key={raffle.id}
            to={`/raffles/${raffle.id}`}
            className="bento-card flex items-center gap-4 transition-colors hover:border-accent-500/40"
          >
            {raffle.banner_url && (
              <img
                src={resolveNewsMediaUrl(raffle.banner_url, true)}
                alt=""
                className="h-16 w-24 shrink-0 rounded-xl object-cover"
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold text-dark-50">{raffle.title}</div>
              <div className="text-sm text-dark-400">
                {t('raffle.drawAt', { date: formatDateTime(raffle.draw_at, i18n.language) })}
              </div>
              <div className="text-sm text-dark-300">
                {t('raffle.myTicketsCount', { count: raffle.my_tickets.total })}
              </div>
            </div>
            <span className="text-xs text-dark-400">{t(`raffle.status.${raffle.status}`)}</span>
            <ChevronRightIcon className="h-5 w-5 text-dark-400" />
          </Link>
        ))}
      </div>
    </div>
  );
}
