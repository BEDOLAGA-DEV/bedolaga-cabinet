import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { adminRafflesApi, type HandoverStatus } from '@/api/raffles';
import { PermissionGate } from '@/components/auth/PermissionGate';
import { ContactLinks } from '@/components/raffles/admin/ContactLinks';
import { ExportButtons } from '@/components/raffles/admin/ExportButtons';
import { RaffleAdminHeader } from '@/components/raffles/admin/RaffleAdminHeader';
import { useAdminRaffle } from '@/components/raffles/admin/useAdminRaffle';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useNativeDialog } from '@/platform/hooks/useNativeDialog';
import { usePermissionStore } from '@/store/permissions';
import { formatDateTime, raffleErrorMessage } from '@/utils/raffle';

const HANDOVER: HandoverStatus[] = ['pending', 'contacted', 'handed_over', 'refused'];

export default function AdminRaffleDraw() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const dialog = useNativeDialog();
  const canEdit = usePermissionStore((s) => s.hasPermission('raffle:edit'));
  const { id, data: raffle, refetch: refetchRaffle } = useAdminRaffle();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [logPage, setLogPage] = useState(1);

  const winners = useQuery({
    queryKey: ['admin-raffle-winners', id],
    queryFn: () => adminRafflesApi.winners(id),
  });
  const log = useQuery({
    queryKey: ['admin-raffle-log', id, logPage],
    queryFn: () => adminRafflesApi.drawLog(id, logPage, 50),
    placeholderData: keepPreviousData,
  });
  const refresh = () => {
    refetchRaffle();
    queryClient.invalidateQueries({ queryKey: ['admin-raffle-winners', id] });
    queryClient.invalidateQueries({ queryKey: ['admin-raffle-log', id] });
  };
  const fail = (err: unknown) => setMessage({ ok: false, text: raffleErrorMessage(err, t) });

  const freeze = useMutation({
    mutationFn: () => adminRafflesApi.freeze(id),
    onSuccess: (r) => {
      refresh();
      setMessage({
        ok: true,
        text: t('admin.raffles.draw.frozen', {
          count: r.entries_count,
          excluded: r.excluded_users,
        }),
      });
    },
    onError: fail,
  });
  const unfreeze = useMutation({
    mutationFn: () => adminRafflesApi.unfreeze(id),
    onSuccess: () => {
      refresh();
      setMessage({ ok: true, text: t('admin.raffles.draw.unfrozen') });
    },
    onError: fail,
  });
  const handover = useMutation({
    mutationFn: ({ winnerId, status }: { winnerId: number; status: HandoverStatus }) =>
      adminRafflesApi.setHandover(id, winnerId, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-raffle-winners', id] }),
    onError: fail,
  });
  const revoke = useMutation({
    mutationFn: (winnerId: number) => adminRafflesApi.revokeWinner(id, winnerId, 'admin'),
    onSuccess: refresh,
    onError: fail,
  });

  const status = raffle?.status;
  const logPages = log.data ? Math.max(1, Math.ceil(log.data.total / 50)) : 1;

  return (
    <div className="space-y-6">
      <RaffleAdminHeader
        raffleId={id}
        title={raffle?.title}
        status={status}
        published={raffle?.is_published}
      />

      <section className="space-y-3 rounded-2xl border border-dark-700 bg-dark-800/40 p-4">
        <h2 className="text-lg font-semibold text-dark-100">{t('admin.raffles.draw.snapshot')}</h2>
        {raffle?.snapshot_hash ? (
          <>
            <p className="text-sm text-dark-300">
              {t('admin.raffles.entries', { count: raffle.frozen_entries_count ?? 0 })} ·{' '}
              {formatDateTime(raffle.frozen_at, i18n.language)}
            </p>
            <code className="block break-all text-xs text-dark-400">{raffle.snapshot_hash}</code>
          </>
        ) : (
          <p className="text-sm text-dark-400">{t('admin.raffles.draw.notFrozen')}</p>
        )}
        <PermissionGate permission="raffle:draw">
          <div className="flex flex-wrap gap-2">
            {status === 'active' && (
              <button
                type="button"
                className="btn-primary"
                disabled={freeze.isPending || raffle?.is_published === false}
                onClick={async () => {
                  if (await dialog.confirm(t('admin.raffles.confirm.freeze'))) freeze.mutate();
                }}
              >
                {t('admin.raffles.actions.freeze')}
              </button>
            )}
            {status === 'frozen' && (
              <button
                type="button"
                className="btn-secondary"
                disabled={unfreeze.isPending}
                onClick={async () => {
                  if (await dialog.confirm(t('admin.raffles.confirm.unfreeze'))) unfreeze.mutate();
                }}
              >
                {t('admin.raffles.actions.unfreeze')}
              </button>
            )}
          </div>
          {status === 'active' && raffle?.is_published === false && (
            <p className="text-xs text-warning-400">{t('admin.raffles.draw.unpublishedFreeze')}</p>
          )}
          <p className="text-xs text-dark-400">{t('admin.raffles.draw.liveHint')}</p>
        </PermissionGate>
        {message && (
          <p
            role={message.ok ? 'status' : 'alert'}
            className={message.ok ? 'text-sm text-success-400' : 'text-sm text-error-400'}
          >
            {message.text}
          </p>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-dark-100">
            {t('admin.raffles.winners.title')}
          </h2>
          <ExportButtons raffleId={id} kinds={['winners']} />
        </div>
        {winners.isLoading && (
          <SkeletonGroup className="space-y-2">
            <Skeleton variant="card" count={2} className="h-16" />
          </SkeletonGroup>
        )}
        {winners.data && winners.data.items.length === 0 && (
          <p className="text-sm text-dark-400">{t('admin.raffles.winners.none')}</p>
        )}
        {winners.data?.items.map((w) => (
          <div
            key={w.id}
            className={`space-y-2 rounded-2xl border p-4 ${w.status === 'revoked' ? 'border-dark-700 bg-dark-800/20' : 'border-dark-700 bg-dark-800/40'}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-lg font-bold tabular-nums text-dark-50">
                  №{w.live_number}
                </span>{' '}
                <span className="text-dark-200">
                  {w.prize_title ?? `#${w.prize_id}`} ·{' '}
                  {t('admin.raffles.winners.slot', { n: w.slot_no })}
                </span>
                {w.public_code && (
                  <span className="ms-2 font-mono text-xs text-dark-400">{w.public_code}</span>
                )}
              </div>
              <span className="text-xs text-dark-400">
                {t(`admin.raffles.winners.status.${w.status}`)}
                {w.revoked_reason &&
                  ` · ${t(`admin.raffles.winners.revokedReason.${w.revoked_reason}`, { defaultValue: w.revoked_reason })}`}
              </span>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              {w.needs_redraw && (
                <span className="rounded-full bg-error-500/15 px-2 py-0.5 text-error-400">
                  {t('admin.raffles.winners.needsRedraw')}
                </span>
              )}
              {w.profile_missing && (
                <span className="rounded-full bg-warning-500/15 px-2 py-0.5 text-warning-400">
                  {t('admin.raffles.winners.profileMissing')}
                </span>
              )}
              {w.handed_over_but_refunded && (
                <span className="rounded-full bg-error-500/15 px-2 py-0.5 text-error-400">
                  {t('admin.raffles.winners.handedOverRefunded')}
                </span>
              )}
            </div>
            <div className="text-sm text-dark-300">
              #{w.user_id} {w.display_name}
              {w.profile && (
                <span className="ms-2 text-dark-200">
                  {[w.profile.last_name, w.profile.first_name, w.profile.middle_name]
                    .filter(Boolean)
                    .join(' ')}
                  {w.profile.phone && ` · ${w.profile.phone}`}
                </span>
              )}
            </div>
            {w.contact_links && (
              <ContactLinks
                links={w.contact_links}
                preferred={w.profile?.preferred_contact}
                size="sm"
              />
            )}
            {w.status === 'confirmed' && (
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-xs text-dark-400">
                  {t('admin.raffles.winners.handover')}
                  <select
                    className="input w-auto"
                    value={w.handover_status}
                    disabled={!canEdit || handover.isPending}
                    onChange={(e) =>
                      handover.mutate({ winnerId: w.id, status: e.target.value as HandoverStatus })
                    }
                  >
                    {HANDOVER.map((s) => (
                      <option key={s} value={s}>
                        {t(`admin.raffles.handoverStatus.${s}`)}
                      </option>
                    ))}
                  </select>
                </label>
                {status === 'frozen' && (
                  <PermissionGate permission="raffle:draw">
                    <button
                      type="button"
                      className="btn-ghost text-error-400"
                      disabled={revoke.isPending}
                      onClick={async () => {
                        if (await dialog.confirm(t('admin.raffles.confirm.revoke')))
                          revoke.mutate(w.id);
                      }}
                    >
                      {t('admin.raffles.winners.revoke')}
                    </button>
                  </PermissionGate>
                )}
              </div>
            )}
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold text-dark-100">{t('admin.raffles.log.title')}</h2>
          {log.data && (
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${log.data.chain_valid ? 'bg-success-500/15 text-success-400' : 'bg-error-500/15 text-error-400'}`}
            >
              {t(
                log.data.chain_valid
                  ? 'admin.raffles.log.chainOk'
                  : 'admin.raffles.log.chainBroken',
              )}
            </span>
          )}
        </div>
        {log.data && log.data.items.length === 0 && (
          <p className="text-sm text-dark-400">{t('admin.raffles.log.empty')}</p>
        )}
        {log.data && log.data.items.length > 0 && (
          <div className="overflow-x-auto rounded-2xl border border-dark-700">
            <table className="w-full text-sm">
              <tbody>
                {log.data.items.map((e) => (
                  <tr key={e.id} className="border-t border-dark-700 first:border-t-0">
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-dark-400">
                      {formatDateTime(e.created_at, i18n.language)}
                    </td>
                    <td className="px-3 py-2 text-dark-100">
                      {t(`admin.raffles.log.action.${e.action}`, { defaultValue: e.action })}
                    </td>
                    <td className="px-3 py-2 text-dark-300">
                      {e.input_raw != null && `«${e.input_raw}» `}
                      {e.live_number != null && `№${e.live_number} `}
                      {e.result &&
                        t(
                          [
                            `admin.raffles.log.result.${e.result}`,
                            `admin.raffles.winners.revokedReason.${e.result}`,
                            `admin.raffles.handoverStatus.${e.result}`,
                          ],
                          { defaultValue: e.result },
                        )}
                    </td>
                    <td className="px-3 py-2 text-xs text-dark-400">
                      {e.actor_user_id != null && `#${e.actor_user_id}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {logPages > 1 && (
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              className="btn-secondary"
              disabled={logPage <= 1}
              onClick={() => setLogPage((p) => p - 1)}
            >
              {t('common.back')}
            </button>
            <span className="text-sm text-dark-300">
              {logPage} / {logPages}
            </span>
            <button
              type="button"
              className="btn-secondary"
              disabled={logPage >= logPages}
              onClick={() => setLogPage((p) => p + 1)}
            >
              {t('common.next')}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
