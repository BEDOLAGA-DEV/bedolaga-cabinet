import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type ParticipantFilters, type TicketStatus } from '@/api/raffles';
import { ContactLinks } from '@/components/raffles/admin/ContactLinks';
import { ExportButtons } from '@/components/raffles/admin/ExportButtons';
import { RaffleAdminHeader } from '@/components/raffles/admin/RaffleAdminHeader';
import { useAdminRaffle } from '@/components/raffles/admin/useAdminRaffle';
import { CARD, EmptyState, Field, LoadError, Pager, Section } from '@/components/raffles/admin/ui';
import { TicketStatusBadge } from '@/components/raffles/TicketStatusBadge';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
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
    <div className="animate-fade-in space-y-6">
      <RaffleAdminHeader
        raffleId={id}
        title={raffle?.title}
        status={raffle?.status}
        published={raffle?.is_published}
      />
      <Section>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setFilters((f) => ({ ...f, q: q.trim() || undefined, page: 1 }));
          }}
        >
          <Field
            label={t(
              pii ? 'admin.raffles.participants.searchPii' : 'admin.raffles.participants.search',
            )}
            hint={pii ? t('admin.raffles.participants.searchExactHint') : undefined}
          >
            <input
              className="input"
              value={q}
              maxLength={64}
              placeholder={pii ? t('admin.raffles.participants.searchPiiPlaceholder') : undefined}
              onChange={(e) => setQ(e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('admin.raffles.participants.status')}>
              <select
                className="input min-w-0"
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
            </Field>
            <Field label={t('admin.raffles.participants.profile')}>
              <select
                className="input min-w-0"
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
            </Field>
          </div>
          <button type="submit" className="btn-primary w-full sm:w-auto">
            {t('admin.raffles.participants.find')}
          </button>
        </form>
        <ExportButtons raffleId={id} />
      </Section>

      {isLoading && (
        <SkeletonGroup className="space-y-2">
          <Skeleton variant="card" count={4} className="h-14" />
        </SkeletonGroup>
      )}
      {isError && <LoadError onRetry={() => refetch()} />}
      {data && !pii && (
        <p className="text-xs text-dark-500">{t('admin.raffles.participants.noPii')}</p>
      )}
      {data && data.items.length === 0 && (
        <EmptyState>{t('admin.raffles.participants.empty')}</EmptyState>
      )}
      {data && data.items.length > 0 && (
        <ul className="space-y-3">
          {data.items.map((p) => (
            <li key={p.user_id} className={cn(CARD, 'space-y-3')}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link
                    to={p.profile_url}
                    className="break-words font-medium text-dark-100 hover:text-accent-400"
                  >
                    <span className="text-dark-500">#{p.user_id}</span>{' '}
                    {pii && p.username ? `@${p.username}` : p.display_name}
                  </Link>
                  {pii && p.profile && (
                    <div className="text-sm text-dark-300">{fullName(p.profile)}</div>
                  )}
                  {pii && p.profile?.phone && (
                    <div className="text-sm text-dark-300">{p.profile.phone}</div>
                  )}
                </div>
                <div className="shrink-0 text-end">
                  <div className="text-lg font-semibold tabular-nums text-dark-100">
                    {p.tickets_total}
                  </div>
                  <div className="text-xs text-dark-500">{t('admin.raffles.counters.tickets')}</div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {STATUSES.filter((s) => (p.tickets_by_status[s] ?? 0) > 0).map((s) => (
                  <span key={s} className="flex items-center gap-1 text-xs text-dark-300">
                    <TicketStatusBadge status={s} /> {p.tickets_by_status[s]}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-dark-400">
                <span>
                  {t('admin.raffles.participants.amount')}: {formatRubles(p.awarded_amount_kopeks)}
                </span>
                <span>
                  {t('admin.raffles.participants.profile')}:{' '}
                  {t(
                    p.has_profile
                      ? 'admin.raffles.participants.profileYes'
                      : 'admin.raffles.participants.profileNo',
                  )}
                </span>
              </div>
              {pii && Object.values(p.contact_links ?? {}).some(Boolean) && (
                <ContactLinks
                  links={p.contact_links}
                  preferred={p.profile?.preferred_contact}
                  size="sm"
                />
              )}
            </li>
          ))}
        </ul>
      )}
      <Pager
        page={page}
        pages={pages}
        onPage={(next) => setFilters((f) => ({ ...f, page: next }))}
      />
    </div>
  );
}
