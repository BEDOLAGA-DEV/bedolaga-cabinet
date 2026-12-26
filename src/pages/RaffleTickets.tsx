import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { rafflesApi, type TicketStatus, type UserTicket } from '@/api/raffles';
import { BackIcon } from '@/components/icons';
import { TicketStatusBadge } from '@/components/raffles/TicketStatusBadge';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { formatDate, formatDateTime } from '@/utils/raffle';

const LIMIT = 20;
const SUMMARY_STATUSES: TicketStatus[] = ['active', 'pending_profile', 'won', 'burned', 'annulled'];

export function TicketRow({ ticket }: { ticket: UserTicket }) {
  const { t, i18n } = useTranslation();
  return (
    <li className="bc-tariff-row is-static flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        {ticket.live_number != null ? (
          <div className="text-lg font-bold tabular-nums text-dark-50">
            {t('raffle.tickets.number', { number: ticket.live_number })}
          </div>
        ) : (
          (ticket.status === 'active' || ticket.status === 'pending_profile') && (
            <div className="text-sm font-medium text-dark-200">
              {t('raffle.tickets.numberLater')}
            </div>
          )
        )}
        <div className="mt-0.5 font-mono text-xs text-dark-400">{ticket.public_code}</div>
        <div className="mt-0.5 text-xs text-dark-400">
          {t('raffle.tickets.issued', { date: formatDateTime(ticket.issued_at, i18n.language) })}
          {ticket.expires_at &&
            ` · ${t('raffle.tickets.expires', { date: formatDate(ticket.expires_at, i18n.language) })}`}
        </div>
        {ticket.carry_over && (
          <div className="mt-0.5 text-xs text-accent-400">{t('raffle.tickets.carryOver')}</div>
        )}
      </div>
      <TicketStatusBadge status={ticket.status} />
    </li>
  );
}

export default function RaffleTickets() {
  const { t } = useTranslation();
  const id = Number(useParams().id);
  const [page, setPage] = useState(1);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['raffle-tickets', id, page],
    queryFn: () => rafflesApi.getTickets(id, page, LIMIT),
    placeholderData: keepPreviousData,
    enabled: Number.isFinite(id),
  });
  // Аннулированные билеты остаются в списке, но в число билетов участника не входят.
  const held = data ? data.total - (data.by_status.annulled ?? 0) : 0;
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Link
          to={`/raffles/${id}`}
          className="bc-back flex h-10 w-10 shrink-0 items-center justify-center border transition-colors"
          aria-label={t('common.back')}
        >
          <BackIcon className="h-5 w-5" />
        </Link>
        <h1 className="min-w-0 break-words text-2xl font-bold tracking-[-0.02em] text-dark-50 sm:text-3xl">
          {t('raffle.myTickets')}
        </h1>
      </div>
      {isLoading && (
        <SkeletonGroup className="space-y-3">
          <Skeleton variant="card" count={3} className="h-20" />
        </SkeletonGroup>
      )}
      {isError && (
        <div role="alert" className="card space-y-3 border-error-500/20 bg-error-500/10">
          <p className="text-error-400">{t('raffle.loadFailed')}</p>
          <button type="button" className="btn-secondary" onClick={() => refetch()}>
            {t('common.retry')}
          </button>
        </div>
      )}
      {data && (
        <>
          <section className="bc-card space-y-3 rounded-3xl border p-5 sm:p-6">
            <div className="text-[17px] font-bold tracking-[-0.01em] tabular-nums text-dark-50">
              {t('raffle.myTicketsCount', { count: held })}
            </div>
            <div className="flex flex-wrap gap-2">
              {SUMMARY_STATUSES.filter((s) => (data.by_status[s] ?? 0) > 0).map((status) => (
                <span
                  key={status}
                  className="inline-flex items-center gap-1.5 text-sm tabular-nums text-dark-300"
                >
                  <TicketStatusBadge status={status} />
                  {data.by_status[status]}
                </span>
              ))}
            </div>
            {(data.by_status.burned ?? 0) > 0 && (
              <p className="text-xs text-dark-400">{t('raffle.tickets.burnedHint')}</p>
            )}
          </section>
          {data.items.length === 0 ? (
            <div className="bc-card rounded-3xl border p-6 text-center text-sm text-dark-400">
              {t('raffle.tickets.empty')}
            </div>
          ) : (
            <ul className="bc-tariff-list">
              {data.items.map((ticket) => (
                <TicketRow key={ticket.public_code} ticket={ticket} />
              ))}
            </ul>
          )}
          {pages > 1 && (
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                className="bc-btn-glass inline-flex min-h-10 items-center justify-center rounded-full px-4 text-sm font-semibold transition-colors disabled:opacity-40"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                {t('common.back')}
              </button>
              <span className="text-sm tabular-nums text-dark-300">
                {page} / {pages}
              </span>
              <button
                type="button"
                className="bc-btn-glass inline-flex min-h-10 items-center justify-center rounded-full px-4 text-sm font-semibold transition-colors disabled:opacity-40"
                disabled={page >= pages}
                onClick={() => setPage((p) => p + 1)}
              >
                {t('common.next')}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
