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
    <div className="space-y-5">
      {raffle.banner_url && (
        <img
          src={resolveNewsMediaUrl(raffle.banner_url, true)}
          alt=""
          className="aspect-[3/1] w-full rounded-3xl object-cover"
        />
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="min-w-0 break-words text-2xl font-bold tracking-[-0.02em] text-dark-50 sm:text-3xl">
          {raffle.title}
        </h1>
        <span
          className="inline-flex rounded-full px-3 py-1 text-xs font-medium text-dark-200"
          style={{ background: 'var(--bc-chip)' }}
        >
          {t(`raffle.status.${raffle.status}`)}
        </span>
      </div>

      <section className="bc-card bc-hero space-y-4 overflow-hidden rounded-3xl border p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-accent-400"
            style={{ background: 'var(--bc-chip)' }}
          >
            <CalendarIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-semibold leading-snug text-dark-50">
              {t('raffle.drawAt', { date: formatDateTime(raffle.draw_at, i18n.language) })}
            </div>
            <div className="mt-0.5 text-xs text-dark-400">
              {t('raffle.timezoneNote', { browser: tz, raffle: raffle.timezone })}
            </div>
            <div className="mt-0.5 text-xs text-dark-400">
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
            className="bc-btn-glass inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-semibold transition-colors sm:w-auto"
          >
            <BroadcastIcon className="h-4 w-4" />
            <span>{t('raffle.stream')}</span>
            <ExternalLinkIcon className="h-4 w-4" />
          </a>
        )}
      </section>

      <section className="bc-card flex flex-wrap items-center justify-between gap-3 rounded-3xl border p-5 sm:p-6">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-accent-400"
            style={{ background: 'var(--bc-chip)' }}
          >
            <TicketIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="text-[17px] font-bold tracking-[-0.01em] tabular-nums text-dark-50">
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
        <Link
          to={`/raffles/${raffle.id}/tickets`}
          className="bc-btn-glass inline-flex min-h-11 items-center justify-center rounded-full px-5 py-2 text-sm font-semibold transition-colors"
        >
          {t('raffle.myTickets')}
        </Link>
      </section>

      {raffle.description_html && (
        <section className="bc-card space-y-2.5 rounded-3xl border p-5 sm:p-6">
          <h2 className="text-[17px] font-bold tracking-[-0.01em] text-dark-50">
            {t('raffle.description')}
          </h2>
          <RaffleHtml html={raffle.description_html} />
        </section>
      )}

      {raffle.prizes.length > 0 && (
        <section className="bc-card space-y-3.5 rounded-3xl border p-5 sm:p-6">
          <h2 className="flex items-center gap-2.5 text-[17px] font-bold tracking-[-0.01em] text-dark-50">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-accent-400"
              style={{ background: 'var(--bc-chip)' }}
            >
              <TrophyIcon className="h-4 w-4" />
            </span>
            {t('raffle.prizes')}
          </h2>
          <ul className="bc-tariff-list">
            {raffle.prizes.map((prize, index) => (
              <li key={index} className="bc-tariff-row is-static">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 font-semibold text-dark-50 [overflow-wrap:anywhere]">
                    {prize.title}
                  </span>
                  {prize.quantity > 1 && (
                    <span
                      className="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums text-dark-200"
                      style={{ background: 'var(--bc-chip)' }}
                    >
                      ×{prize.quantity}
                    </span>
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

      <section className="bc-card space-y-3.5 rounded-3xl border p-5 sm:p-6">
        <h2 className="text-[17px] font-bold tracking-[-0.01em] text-dark-50">
          {t('raffle.howToGet')}
        </h2>
        <p className="text-sm text-dark-300">{t('raffle.howToGetText')}</p>
        <ThresholdsTable thresholds={raffle.thresholds} />
        {raffle.max_tickets_per_user != null && (
          <p className="text-sm text-dark-300">
            {t('raffle.ticketLimit', { limit: raffle.max_tickets_per_user })}
          </p>
        )}
        {canEarn && (
          <Link
            to="/balance/top-up"
            className="bc-btn-main inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 py-2.5 text-[15px] font-semibold transition-colors sm:w-auto"
          >
            <WalletIcon className="h-4 w-4" />
            <span>{t('raffle.topUp')}</span>
          </Link>
        )}
      </section>

      {raffle.rules_html && (
        <section className="bc-card space-y-2.5 rounded-3xl border p-5 sm:p-6" id="rules">
          <h2 className="text-[17px] font-bold tracking-[-0.01em] text-dark-50">
            {t('raffle.rules')}
          </h2>
          <RaffleHtml html={raffle.rules_html} />
        </section>
      )}

      {showProfile && (
        <section className="bc-card space-y-3.5 rounded-3xl border p-5 sm:p-6" id="profile">
          <h2 className="text-[17px] font-bold tracking-[-0.01em] text-dark-50">
            {t('raffle.profile.title')}
          </h2>
          <p className="text-sm text-dark-300">
            {raffle.profile.mode === 'before_draw'
              ? t('raffle.profile.modeBeforeDraw')
              : t('raffle.profile.modeAtHandover')}
          </p>
          {raffle.profile.complete ? (
            <p className="text-sm font-medium text-success-400">{t('raffle.profile.complete')}</p>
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
        <section className="bc-card space-y-2 rounded-3xl border p-5 sm:p-6">
          <h2 className="text-[17px] font-bold tracking-[-0.01em] text-dark-50">
            {t('raffle.snapshot')}
          </h2>
          <p className="text-sm tabular-nums text-dark-300">
            {t('raffle.snapshotEntries', { count: raffle.frozen_entries_count ?? 0 })}
          </p>
          <code className="block break-all text-xs text-dark-400">{raffle.snapshot_hash}</code>
          {raffle.numbers_published && (
            <Link
              to={`/raffles/${raffle.id}/numbers`}
              className="bc-btn-glass mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-semibold transition-colors sm:w-auto"
            >
              <ListBulletIcon className="h-4 w-4" />
              <span>{t('raffle.publicNumbers.open')}</span>
            </Link>
          )}
        </section>
      )}
    </div>
  );
}
