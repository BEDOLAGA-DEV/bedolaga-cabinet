import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi } from '@/api/raffles';
import { RaffleAdminHeader } from '@/components/raffles/admin/RaffleAdminHeader';
import { useAdminRaffle } from '@/components/raffles/admin/useAdminRaffle';
import { TicketStatusBadge } from '@/components/raffles/TicketStatusBadge';
import { LoadError, Section } from '@/components/raffles/admin/ui';
import { StatCard } from '@/components/stats';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { getPaymentMethodLabel } from '@/constants/paymentMethods';
import { formatRubles } from '@/utils/raffle';

export default function AdminRaffleStats() {
  const { t } = useTranslation();
  const { id, data: raffle } = useAdminRaffle();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-raffle-stats', id],
    queryFn: () => adminRafflesApi.stats(id),
  });

  return (
    <div className="animate-fade-in space-y-6">
      <RaffleAdminHeader
        raffleId={id}
        title={raffle?.title}
        status={raffle?.status}
        published={raffle?.is_published}
      />
      {isLoading && (
        <SkeletonGroup className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Skeleton variant="card" count={4} className="h-20" />
        </SkeletonGroup>
      )}
      {isError && <LoadError onRetry={() => refetch()} />}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard
              label={t('admin.raffles.counters.participants')}
              value={data.participants_count}
            />
            <StatCard label={t('admin.raffles.counters.tickets')} value={data.tickets_total} />
            <StatCard
              label={t('admin.raffles.stats.realPayments')}
              value={formatRubles(data.real_payments_total_kopeks)}
              subValue={t('admin.raffles.stats.paymentsCount', { count: data.real_payments_count })}
            />
            <StatCard
              label={t('admin.raffles.stats.awarded')}
              value={formatRubles(data.awarded_amount_kopeks)}
            />
          </div>
          <p className="text-xs text-dark-500">{t('admin.raffles.stats.realPaymentsHint')}</p>

          <Section title={t('admin.raffles.stats.byStatus')}>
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
          </Section>

          <Section title={t('admin.raffles.stats.byMethod')}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-dark-500">
                  <tr>
                    <th className="px-2 py-2 first:ps-0 last:pe-0 text-start font-medium">
                      {t('admin.raffles.stats.method')}
                    </th>
                    <th className="px-2 py-2 first:ps-0 last:pe-0 text-end font-medium">
                      {t('admin.raffles.stats.count')}
                    </th>
                    <th className="px-2 py-2 first:ps-0 last:pe-0 text-end font-medium">
                      {t('admin.raffles.stats.amount')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.by_method.map((row) => (
                    <tr key={row.payment_method} className="border-t border-dark-700">
                      <td className="px-2 py-2 first:ps-0 last:pe-0 text-dark-100">
                        {getPaymentMethodLabel(row.payment_method, t) ?? row.payment_method}
                      </td>
                      <td className="px-2 py-2 first:ps-0 last:pe-0 text-end tabular-nums text-dark-200">
                        {row.count}
                      </td>
                      <td className="px-2 py-2 first:ps-0 last:pe-0 text-end tabular-nums text-dark-200">
                        {formatRubles(row.amount_kopeks)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section title={t('admin.raffles.stats.daily')}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-dark-500">
                  <tr>
                    <th className="px-2 py-2 first:ps-0 last:pe-0 text-start font-medium">
                      {t('admin.raffles.stats.date')}
                    </th>
                    <th className="px-2 py-2 first:ps-0 last:pe-0 text-end font-medium">
                      {t('admin.raffles.stats.awards')}
                    </th>
                    <th className="px-2 py-2 first:ps-0 last:pe-0 text-end font-medium">
                      {t('admin.raffles.counters.tickets')}
                    </th>
                    <th className="px-2 py-2 first:ps-0 last:pe-0 text-end font-medium">
                      {t('admin.raffles.stats.amount')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.daily.map((row) => (
                    <tr key={row.date} className="border-t border-dark-700">
                      <td className="px-2 py-2 first:ps-0 last:pe-0 text-dark-100">{row.date}</td>
                      <td className="px-2 py-2 first:ps-0 last:pe-0 text-end tabular-nums text-dark-200">
                        {row.awards}
                      </td>
                      <td className="px-2 py-2 first:ps-0 last:pe-0 text-end tabular-nums text-dark-200">
                        {row.tickets}
                      </td>
                      <td className="px-2 py-2 first:ps-0 last:pe-0 text-end tabular-nums text-dark-200">
                        {formatRubles(row.amount_kopeks)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </>
      )}
    </div>
  );
}
