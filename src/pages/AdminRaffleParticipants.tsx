import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type ParticipantFilters, type TicketStatus } from '@/api/raffles';
import { ContactLinks } from '@/components/raffles/admin/ContactLinks';
import { ExportButtons } from '@/components/raffles/admin/ExportButtons';
import { RaffleAdminHeader } from '@/components/raffles/admin/RaffleAdminHeader';
import { useAdminRaffle } from '@/components/raffles/admin/useAdminRaffle';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { formatRubles } from '@/utils/raffle';

const LIMIT = 50;
const STATUSES: TicketStatus[] = ['active', 'pending_profile', 'won', 'burned', 'annulled'];

function fullName(p: {
  last_name: string | null;
  first_name: string | null;
  middle_name: string | null;
}) {
  return [p.last_name, p.first_name, p.middle_name].filter(Boolean).join(' ') || '—';
}

export default function AdminRaffleParticipants() {
  const { t } = useTranslation();
  const { id, data: raffle } = useAdminRaffle();
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<ParticipantFilters>({ page: 1, limit: LIMIT });
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-raffle-participants', id, filters],
    queryFn: () => adminRafflesApi.participants(id, filters),
    placeholderData: keepPreviousData,
  });
  const page = filters.page ?? 1;
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;
  const pii = Boolean(data?.include_pii);

  return (
    <div className="space-y-6">
      <RaffleAdminHeader
        raffleId={id}
        title={raffle?.title}
        status={raffle?.status}
        published={raffle?.is_published}
      />
      <ExportButtons raffleId={id} />
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters((f) => ({ ...f, q: q.trim() || undefined, page: 1 }));
        }}
      >
        <label className="min-w-[200px] flex-1">
          <span className="mb-1 block text-xs text-dark-400">
            {t(pii ? 'admin.raffles.participants.searchPii' : 'admin.raffles.participants.search')}
          </span>
          <input
            className="input"
            value={q}
            maxLength={64}
            placeholder={pii ? t('admin.raffles.participants.searchPiiPlaceholder') : undefined}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <select
          className="input w-auto"
          aria-label={t('admin.raffles.participants.status')}
          value={filters.status ?? ''}
          onChange={(e) =>
            setFilters((f) => ({
              ...f,
              status: (e.target.value || undefined) as TicketStatus | undefined,
              page: 1,
            }))
          }
        >
          <option value="">{t('common.all')}</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`raffle.ticketStatus.${s}`)}
            </option>
          ))}
        </select>
        <select
          className="input w-auto"
          aria-label={t('admin.raffles.participants.profile')}
          value={filters.has_profile == null ? '' : String(filters.has_profile)}
          onChange={(e) =>
            setFilters((f) => ({
              ...f,
              has_profile: e.target.value === '' ? undefined : e.target.value === 'true',
              page: 1,
            }))
          }
        >
          <option value="">{t('admin.raffles.participants.profileAny')}</option>
          <option value="true">{t('admin.raffles.participants.profileYes')}</option>
          <option value="false">{t('admin.raffles.participants.profileNo')}</option>
        </select>
        <button type="submit" className="btn-primary">
          {t('admin.raffles.participants.find')}
        </button>
      </form>
      {pii && (
        <p className="-mt-2 text-xs text-dark-400">
          {t('admin.raffles.participants.searchExactHint')}
        </p>
      )}

      {isLoading && (
        <SkeletonGroup className="space-y-2">
          <Skeleton variant="card" count={4} className="h-14" />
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
      {data && !pii && (
        <p className="text-xs text-dark-400">{t('admin.raffles.participants.noPii')}</p>
      )}
      {data && data.items.length === 0 && (
        <p className="text-dark-400">{t('admin.raffles.participants.empty')}</p>
      )}
      {data && data.items.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-dark-700">
          <table className="w-full text-sm">
            <thead className="bg-dark-800/60 text-dark-400">
              <tr>
                <th className="px-3 py-2 text-start font-medium">
                  {t('admin.raffles.participants.user')}
                </th>
                <th className="px-3 py-2 text-end font-medium">
                  {t('admin.raffles.counters.tickets')}
                </th>
                <th className="px-3 py-2 text-end font-medium">
                  {t('admin.raffles.participants.amount')}
                </th>
                <th className="px-3 py-2 text-start font-medium">
                  {t('admin.raffles.participants.profile')}
                </th>
                {pii && (
                  <th className="px-3 py-2 text-start font-medium">
                    {t('admin.raffles.participants.contacts')}
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {data.items.map((p) => (
                <tr key={p.user_id} className="border-t border-dark-700 align-top">
                  <td className="px-3 py-2">
                    <Link to={p.profile_url} className="text-accent-400 hover:underline">
                      #{p.user_id}
                    </Link>{' '}
                    <span className="text-dark-200">
                      {pii && p.username ? `@${p.username}` : p.display_name}
                    </span>
                    {pii && p.profile && (
                      <div className="text-xs text-dark-300">{fullName(p.profile)}</div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-end tabular-nums text-dark-100">
                    {p.tickets_total}
                    <div className="text-xs text-dark-400">
                      {STATUSES.filter((s) => (p.tickets_by_status[s] ?? 0) > 0)
                        .map((s) => `${t(`raffle.ticketStatus.${s}`)}: ${p.tickets_by_status[s]}`)
                        .join(', ')}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-end tabular-nums text-dark-200">
                    {formatRubles(p.awarded_amount_kopeks)}
                  </td>
                  <td className="px-3 py-2 text-dark-300">
                    {t(
                      p.has_profile
                        ? 'admin.raffles.participants.profileYes'
                        : 'admin.raffles.participants.profileNo',
                    )}
                  </td>
                  {pii && (
                    <td className="px-3 py-2">
                      {p.profile?.phone && (
                        <div className="text-xs text-dark-200">{p.profile.phone}</div>
                      )}
                      <ContactLinks
                        links={p.contact_links}
                        preferred={p.profile?.preferred_contact}
                        size="sm"
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            className="btn-secondary"
            disabled={page <= 1}
            onClick={() => setFilters((f) => ({ ...f, page: page - 1 }))}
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
            onClick={() => setFilters((f) => ({ ...f, page: page + 1 }))}
          >
            {t('common.next')}
          </button>
        </div>
      )}
    </div>
  );
}
