import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { rafflesApi } from '@/api/raffles';
import { resolveNewsMediaUrl } from '@/api/newsMedia';
import {
  BroadcastIcon,
  CalendarIcon,
  ExternalLinkIcon,
  ListBulletIcon,
  TicketIcon,
  TrophyIcon,
  WalletIcon,
} from '@/components/icons';
import { RaffleCountdown } from '@/components/raffles/RaffleCountdown';
import { RaffleHtml } from '@/components/raffles/RaffleHtml';
import { RaffleProfileForm } from '@/components/raffles/RaffleProfileForm';
import { ThresholdsTable } from '@/components/raffles/ThresholdsTable';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { formatDateTime } from '@/utils/raffle';

export default function RaffleDetail() {
  const { t, i18n } = useTranslation();
  const id = Number(useParams().id);
  const {
    data: raffle,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['raffle', id],
    queryFn: () => rafflesApi.get(id),
    enabled: Number.isFinite(id),
  });

  if (isLoading) {
    return (
      <SkeletonGroup className="space-y-4">
        <Skeleton variant="card" className="h-48" />
        <Skeleton variant="card" className="h-32" />
      </SkeletonGroup>
    );
  }
  if (isError || !raffle) {
    return (
      <div role="alert" className="card space-y-3 border-error-500/20 bg-error-500/10">
        <p className="text-error-400">{t('raffle.loadFailed')}</p>
        <button type="button" className="btn-secondary" onClick={() => refetch()}>
          {t('common.retry')}
        </button>
      </div>
    );
  }

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const showProfile = raffle.profile.mode !== 'none' && raffle.status !== 'completed';
  const canEarn = raffle.status === 'active';

  return (
    <div className="space-y-6">
      {raffle.banner_url && (
        <img
          src={resolveNewsMediaUrl(raffle.banner_url, true)}
          alt=""
          className="aspect-[3/1] w-full rounded-3xl object-cover"
        />
      )}
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-dark-50 sm:text-3xl">{raffle.title}</h1>
        <span className="inline-flex rounded-full bg-dark-800 px-2.5 py-0.5 text-xs text-dark-300">
          {t(`raffle.status.${raffle.status}`)}
        </span>
      </div>

      <section className="bento-card space-y-4">
        <div className="flex items-start gap-3">
          <CalendarIcon className="mt-0.5 h-5 w-5 shrink-0 text-accent-400" />
          <div>
            <div className="font-semibold text-dark-50">
              {t('raffle.drawAt', { date: formatDateTime(raffle.draw_at, i18n.language) })}
            </div>
            <div className="text-xs text-dark-400">
              {t('raffle.timezoneNote', { browser: tz, raffle: raffle.timezone })}
            </div>
            <div className="text-xs text-dark-400">
              {t('raffle.accrualPeriod', {
                from: formatDateTime(raffle.accrual_starts_at, i18n.language),
                to: formatDateTime(raffle.accrual_ends_at, i18n.language),
              })}
            </div>
          </div>
        </div>
        {raffle.status !== 'completed' && <RaffleCountdown drawAt={raffle.draw_at} />}
        {raffle.stream_url && (
          <a
            href={raffle.stream_url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary w-full sm:w-auto"
          >
            <BroadcastIcon className="h-4 w-4" /> {t('raffle.stream')}
            <ExternalLinkIcon className="h-4 w-4" />
          </a>
        )}
      </section>

      <section className="bento-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <TicketIcon className="h-6 w-6 text-accent-400" />
          <div>
            <div className="text-lg font-semibold text-dark-100">
              {t('raffle.myTicketsCount', { count: raffle.my_tickets_summary.total })}
            </div>
            {raffle.my_tickets_summary.pending_profile > 0 && (
              <div className="text-sm text-warning-400">
                {t('raffle.pendingProfileCount', {
                  count: raffle.my_tickets_summary.pending_profile,
                })}
              </div>
            )}
          </div>
        </div>
        <Link to={`/raffles/${raffle.id}/tickets`} className="btn-secondary">
          {t('raffle.myTickets')}
        </Link>
      </section>

      {raffle.description_html && (
        <section className="bento-card space-y-2">
          <h2 className="text-lg font-semibold text-dark-100">{t('raffle.description')}</h2>
          <RaffleHtml html={raffle.description_html} />
        </section>
      )}

      {raffle.prizes.length > 0 && (
        <section className="bento-card space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-dark-100">
            <TrophyIcon className="h-5 w-5 text-accent-400" /> {t('raffle.prizes')}
          </h2>
          <ul className="space-y-2">
            {raffle.prizes.map((prize, index) => (
              <li key={index} className="rounded-2xl bg-dark-800/50 px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-dark-50">{prize.title}</span>
                  {prize.quantity > 1 && (
                    <span className="text-sm text-dark-300">×{prize.quantity}</span>
                  )}
                </div>
                {prize.description && (
                  <p className="mt-1 text-sm text-dark-400">{prize.description}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="bento-card space-y-3">
        <h2 className="text-lg font-semibold text-dark-100">{t('raffle.howToGet')}</h2>
        <p className="text-sm text-dark-300">{t('raffle.howToGetText')}</p>
        <ThresholdsTable thresholds={raffle.thresholds} />
        {raffle.max_tickets_per_user != null && (
          <p className="text-sm text-dark-300">
            {t('raffle.ticketLimit', { limit: raffle.max_tickets_per_user })}
          </p>
        )}
        {canEarn && (
          <Link to="/balance/top-up" className="btn-primary w-full sm:w-auto">
            <WalletIcon className="h-4 w-4" /> {t('raffle.topUp')}
          </Link>
        )}
      </section>

      {raffle.rules_html && (
        <section className="bento-card space-y-2" id="rules">
          <h2 className="text-lg font-semibold text-dark-100">{t('raffle.rules')}</h2>
          <RaffleHtml html={raffle.rules_html} />
        </section>
      )}

      {showProfile && (
        <section className="bento-card space-y-3" id="profile">
          <h2 className="text-lg font-semibold text-dark-100">{t('raffle.profile.title')}</h2>
          <p className="text-sm text-dark-300">
            {raffle.profile.mode === 'before_draw'
              ? t('raffle.profile.modeBeforeDraw')
              : t('raffle.profile.modeAtHandover')}
          </p>
          {raffle.profile.complete ? (
            <p className="text-sm text-success-400">{t('raffle.profile.complete')}</p>
          ) : (
            raffle.profile.missing_fields.length > 0 && (
              <p className="text-sm text-warning-400">
                {t('raffle.profile.missing', {
                  fields: raffle.profile.missing_fields
                    .map((f) => t(`raffle.profile.fields.${f}`, { defaultValue: f }))
                    .join(', '),
                })}
              </p>
            )
          )}
          <RaffleProfileForm raffleId={raffle.id} rulesAccepted={raffle.profile.rules_accepted} />
        </section>
      )}

      {raffle.snapshot_hash && (
        <section className="bento-card space-y-1">
          <h2 className="text-lg font-semibold text-dark-100">{t('raffle.snapshot')}</h2>
          <p className="text-sm text-dark-300">
            {t('raffle.snapshotEntries', { count: raffle.frozen_entries_count ?? 0 })}
          </p>
          <code className="block break-all text-xs text-dark-400">{raffle.snapshot_hash}</code>
          {raffle.numbers_published && (
            <Link
              to={`/raffles/${raffle.id}/numbers`}
              className="btn-secondary mt-2 w-full sm:w-auto"
            >
              <ListBulletIcon className="h-4 w-4" /> {t('raffle.publicNumbers.open')}
            </Link>
          )}
        </section>
      )}
    </div>
  );
}
