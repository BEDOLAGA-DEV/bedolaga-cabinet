import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi } from '@/api/raffles';
import { RaffleAdminHeader } from '@/components/raffles/admin/RaffleAdminHeader';
import { useAdminRaffle } from '@/components/raffles/admin/useAdminRaffle';
import { TicketStatusBadge } from '@/components/raffles/TicketStatusBadge';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { formatRubles } from '@/utils/raffle';

function Tile({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl bg-dark-800/60 p-4">
      <div className="text-xs text-dark-400">{label}</div>
      <div className="text-xl font-semibold tabular-nums text-dark-50">{value}</div>
      {hint && <div className="mt-1 text-xs text-dark-400">{hint}</div>}
    </div>
  );
}

export default function AdminRaffleStats() {
  const { t } = useTranslation();
  const { id, data: raffle } = useAdminRaffle();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-raffle-stats', id],
    queryFn: () => adminRafflesApi.stats(id),
  });

  return (
    <div className="space-y-6">
      <RaffleAdminHeader
        raffleId={id}
        title={raffle?.title}
        status={raffle?.status}
        published={raffle?.is_published}
      />
      {isLoading && (
        <SkeletonGroup className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Skeleton variant="card" count={4} className="h-20" />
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
      {data && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Tile
              label={t('admin.raffles.counters.participants')}
              value={data.participants_count}
            />
            <Tile label={t('admin.raffles.counters.tickets')} value={data.tickets_total} />
            <Tile
              label={t('admin.raffles.stats.realPayments')}
              value={formatRubles(data.real_payments_total_kopeks)}
              hint={t('admin.raffles.stats.paymentsCount', { count: data.real_payments_count })}
            />
            <Tile
              label={t('admin.raffles.stats.awarded')}
              value={formatRubles(data.awarded_amount_kopeks)}
            />
          </div>
          <p className="text-xs text-dark-400">{t('admin.raffles.stats.realPaymentsHint')}</p>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-dark-100">
              {t('admin.raffles.stats.byStatus')}
            </h2>
            <div className="flex flex-wrap gap-3">
              {Object.entries(data.tickets_by_status).map(([status, count]) => (
                <span key={status} className="flex items-center gap-1.5 text-sm text-dark-200">
                  <TicketStatusBadge status={status} /> {count}
                </span>
              ))}
            </div>
            {Object.keys(data.awards_by_status).length > 0 && (
              <div className="flex flex-wrap gap-3 text-sm text-dark-300">
                {Object.entries(data.awards_by_status).map(([status, v]) => (
                  <span key={status}>
                    {t(`admin.raffles.awardStatus.${status}`, { defaultValue: status })}: {v.count}{' '}
                    · {formatRubles(v.amount_kopeks)}
                  </span>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-dark-100">
              {t('admin.raffles.stats.byMethod')}
            </h2>
            <div className="overflow-x-auto rounded-2xl border border-dark-700">
              <table className="w-full text-sm">
                <thead className="bg-dark-800/60 text-dark-400">
                  <tr>
                    <th className="px-3 py-2 text-start font-medium">
                      {t('admin.raffles.stats.method')}
                    </th>
                    <th className="px-3 py-2 text-end font-medium">
                      {t('admin.raffles.stats.count')}
                    </th>
                    <th className="px-3 py-2 text-end font-medium">
                      {t('admin.raffles.stats.amount')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.by_method.map((row) => (
                    <tr key={row.payment_method} className="border-t border-dark-700">
                      <td className="px-3 py-2 text-dark-100">{row.payment_method}</td>
                      <td className="px-3 py-2 text-end tabular-nums text-dark-200">{row.count}</td>
                      <td className="px-3 py-2 text-end tabular-nums text-dark-200">
                        {formatRubles(row.amount_kopeks)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-2">
            <h2 className="text-lg font-semibold text-dark-100">
              {t('admin.raffles.stats.daily')}
            </h2>
            <div className="overflow-x-auto rounded-2xl border border-dark-700">
              <table className="w-full text-sm">
                <thead className="bg-dark-800/60 text-dark-400">
                  <tr>
                    <th className="px-3 py-2 text-start font-medium">
                      {t('admin.raffles.stats.date')}
                    </th>
                    <th className="px-3 py-2 text-end font-medium">
                      {t('admin.raffles.stats.awards')}
                    </th>
                    <th className="px-3 py-2 text-end font-medium">
                      {t('admin.raffles.counters.tickets')}
                    </th>
                    <th className="px-3 py-2 text-end font-medium">
                      {t('admin.raffles.stats.amount')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.daily.map((row) => (
                    <tr key={row.date} className="border-t border-dark-700">
                      <td className="px-3 py-2 text-dark-100">{row.date}</td>
                      <td className="px-3 py-2 text-end tabular-nums text-dark-200">
                        {row.awards}
                      </td>
                      <td className="px-3 py-2 text-end tabular-nums text-dark-200">
                        {row.tickets}
                      </td>
                      <td className="px-3 py-2 text-end tabular-nums text-dark-200">
                        {formatRubles(row.amount_kopeks)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
