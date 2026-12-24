import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type AdminAward } from '@/api/raffles';
import { PermissionGate } from '@/components/auth/PermissionGate';
import { RaffleAdminHeader } from '@/components/raffles/admin/RaffleAdminHeader';
import { useAdminRaffle } from '@/components/raffles/admin/useAdminRaffle';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useNativeDialog } from '@/platform/hooks/useNativeDialog';
import {
  formatDateTime,
  formatRubles,
  isCapReachedAward,
  raffleErrorMessage,
} from '@/utils/raffle';

const LIMIT = 50;
type Reason = 'admin' | 'payment_refund' | 'payment_disputed';

export default function AdminRaffleAccruals() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const dialog = useNativeDialog();
  const { id, data: raffle } = useAdminRaffle();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [reason, setReason] = useState<Reason>('admin');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-raffle-accruals', id, status, page],
    queryFn: () =>
      adminRafflesApi.accruals(id, { status: status || undefined, page, limit: LIMIT }),
    placeholderData: keepPreviousData,
  });
  const annul = useMutation({
    mutationFn: (award: AdminAward) => adminRafflesApi.annulAccrual(id, award.id, reason),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['admin-raffle-accruals', id] });
      queryClient.invalidateQueries({ queryKey: ['admin-raffle', id] });
      setMessage({
        ok: true,
        text: t('admin.raffles.accruals.annulled', {
          tickets: result.tickets_annulled,
          winners: result.winners_revoked.length,
        }),
      });
    },
    onError: (err) => setMessage({ ok: false, text: raffleErrorMessage(err, t) }),
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;

  return (
    <div className="space-y-6">
      <RaffleAdminHeader
        raffleId={id}
        title={raffle?.title}
        status={raffle?.status}
        published={raffle?.is_published}
      />
      <div className="flex flex-wrap items-end gap-2">
        <select
          className="input w-auto"
          aria-label={t('admin.raffles.accruals.status')}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">{t('common.all')}</option>
          {['active', 'annulled', 'late'].map((s) => (
            <option key={s} value={s}>
              {t(`admin.raffles.awardStatus.${s}`)}
            </option>
          ))}
        </select>
        <PermissionGate permission="raffle:edit">
          <label className="text-xs text-dark-400">
            {t('admin.raffles.accruals.reason')}
            <select
              className="input mt-1 w-auto"
              value={reason}
              onChange={(e) => setReason(e.target.value as Reason)}
            >
              {(['admin', 'payment_refund', 'payment_disputed'] as const).map((r) => (
                <option key={r} value={r}>
                  {t(`admin.raffles.accruals.reasons.${r}`)}
                </option>
              ))}
            </select>
          </label>
        </PermissionGate>
      </div>
      {message && (
        <p
          role={message.ok ? 'status' : 'alert'}
          className={message.ok ? 'text-sm text-success-400' : 'text-sm text-error-400'}
        >
          {message.text}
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
      {data && data.items.length === 0 && (
        <p className="text-dark-400">{t('admin.raffles.accruals.empty')}</p>
      )}
      {data && data.items.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-dark-700">
          <table className="w-full text-sm">
            <thead className="bg-dark-800/60 text-dark-400">
              <tr>
                <th className="px-3 py-2 text-start font-medium">
                  {t('admin.raffles.accruals.payment')}
                </th>
                <th className="px-3 py-2 text-start font-medium">
                  {t('admin.raffles.participants.user')}
                </th>
                <th className="px-3 py-2 text-end font-medium">
                  {t('admin.raffles.stats.amount')}
                </th>
                <th className="px-3 py-2 text-end font-medium">
                  {t('admin.raffles.counters.tickets')}
                </th>
                <th className="px-3 py-2 text-start font-medium">
                  {t('admin.raffles.accruals.status')}
                </th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {data.items.map((a) => (
                <tr key={a.id} className="border-t border-dark-700 align-top">
                  <td className="px-3 py-2 text-dark-100">
                    {a.payment_method ?? a.source_kind}
                    <div className="break-all text-xs text-dark-400">{a.source_key}</div>
                    <div className="text-xs text-dark-400">
                      {formatDateTime(a.paid_at, i18n.language)}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <Link
                      to={`/admin/users/${a.user_id}`}
                      className="text-accent-400 hover:underline"
                    >
                      #{a.user_id}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-end tabular-nums text-dark-200">
                    {formatRubles(a.amount_kopeks)}
                    {a.threshold_min_kopeks != null && (
                      <div className="text-xs text-dark-400">
                        {t('raffle.thresholds.from', {
                          amount: formatRubles(a.threshold_min_kopeks),
                        })}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-end tabular-nums text-dark-100">
                    {a.tickets_count}
                    {isCapReachedAward(a) && (
                      <div className="text-xs text-warning-400">
                        {t('admin.raffles.accruals.capReached')}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-dark-300">
                    {t(`admin.raffles.awardStatus.${a.status}`)}
                    {a.annul_reason && (
                      <div className="text-xs text-dark-400">
                        {t(`admin.raffles.accruals.reasons.${a.annul_reason}`, a.annul_reason)}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-end">
                    {a.status === 'active' && (
                      <PermissionGate permission="raffle:edit">
                        <button
                          type="button"
                          className="btn-danger min-h-0 px-2 py-1 text-xs"
                          disabled={annul.isPending}
                          onClick={async () => {
                            if (await dialog.confirm(t('admin.raffles.accruals.annulConfirm')))
                              annul.mutate(a);
                          }}
                        >
                          {t('admin.raffles.accruals.annul')}
                        </button>
                      </PermissionGate>
                    )}
                  </td>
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
            onClick={() => setPage((p) => p - 1)}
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
            onClick={() => setPage((p) => p + 1)}
          >
            {t('common.next')}
          </button>
        </div>
      )}
    </div>
  );
}
