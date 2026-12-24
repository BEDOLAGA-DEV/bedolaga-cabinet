import { usePermissionStore } from '@/store/permissions';
import { useParams, useNavigate } from 'react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { withdrawalApi } from '../api/withdrawals';
import { AdminBackButton } from '../components/admin';
import { WarningIcon } from '@/components/icons';
import { useCurrency } from '../hooks/useCurrency';
import {
  getRiskConfirmationRequired,
  parseRiskAnalysis,
  withdrawalHoldState,
} from '../utils/withdrawalRisk';
import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { useNativeDialog } from '@/platform';
import { useState } from 'react';
import { PageSkeleton, Skeleton } from '@/components/ui/skeleton';
import {
  formatDate,
  getWithdrawalStatusBadge,
  getRiskColor,
  getRiskLevelColor,
} from '../utils/withdrawalUtils';

export default function AdminWithdrawalDetail() {
  const canApprove = usePermissionStore((state) => state.hasPermission('withdrawals:approve'));
  const canReject = usePermissionStore((state) => state.hasPermission('withdrawals:reject'));
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { formatWithCurrency } = useCurrency();
  const { confirm } = useNativeDialog();
  const [approveError, setApproveError] = useState<string | null>(null);

  // Fetch detail
  const {
    data: detail,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['admin-withdrawal-detail', id],
    queryFn: () => withdrawalApi.getDetail(Number(id)),
    enabled: !!id,
  });

  // Mutations
  const refreshWithdrawal = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-withdrawal-detail', id] });
    queryClient.invalidateQueries({ queryKey: ['admin-withdrawals'] });
  };

  const confirmRisk = (riskScore: number, threshold: number) =>
    confirm(t('admin.withdrawals.detail.riskConfirm', { score: riskScore, threshold }));

  const approveMutation = useMutation({
    mutationFn: (confirmRiskFlag: boolean) =>
      withdrawalApi.approve(Number(id), undefined, confirmRiskFlag),
    onSuccess: refreshWithdrawal,
    onError: async (err, confirmRiskFlag) => {
      // The threshold may have changed or the card is stale: ask now and repeat.
      const risk = getRiskConfirmationRequired(err);
      if (risk && !confirmRiskFlag) {
        refreshWithdrawal();
        if (await confirmRisk(risk.riskScore, risk.threshold)) approveMutation.mutate(true);
        return;
      }
      setApproveError(getLocalizedApiErrorMessage(err, t('common.error'), t));
      // «Заявка уже обработана» and similar: the card is out of date.
      refreshWithdrawal();
    },
  });

  const handleApprove = async () => {
    if (!detail) return;
    setApproveError(null);
    if (detail.requires_risk_confirmation) {
      const ok = await confirmRisk(detail.risk_score, detail.risk_confirm_threshold ?? 0);
      if (!ok) return;
      approveMutation.mutate(true);
      return;
    }
    approveMutation.mutate(false);
  };

  const completeMutation = useMutation({
    mutationFn: () => withdrawalApi.complete(Number(id)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-withdrawal-detail', id] });
      queryClient.invalidateQueries({ queryKey: ['admin-withdrawals'] });
    },
  });

  // Loading
  if (isLoading) {
    return (
      <PageSkeleton variant="admin" leading={1} titleWidth="w-56" className="space-y-6">
        <Skeleton variant="card" count={2} className="h-40" />
      </PageSkeleton>
    );
  }

  // Error
  if (error || !detail) {
    return (
      <div className="animate-fade-in">
        <div className="mb-6 flex items-center gap-3">
          <AdminBackButton to="/admin/withdrawals" />
          <h1 className="text-xl font-semibold text-dark-100">
            {t('admin.withdrawals.detail.title')}
          </h1>
        </div>
        <div className="rounded-xl border border-error-500/30 bg-error-500/10 p-6 text-center">
          <p className="text-error-400">{t('admin.withdrawals.detail.loadError')}</p>
          <button
            onClick={() => navigate('/admin/withdrawals')}
            className="mt-4 text-sm text-dark-400 hover:text-dark-200"
          >
            {t('common.back')}
          </button>
        </div>
      </div>
    );
  }

  const badge = getWithdrawalStatusBadge(detail.status);
  const riskColor = getRiskColor(detail.risk_score);

  // Разбор риска: бот кладёт разбивку в details — см. utils/withdrawalRisk.
  const { flags, sections: riskSections } = parseRiskAnalysis(detail.risk_analysis);

  const riskLevelKey = detail.risk_level;
  const riskLevelBadge = getRiskLevelColor(riskLevelKey);

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <AdminBackButton to="/admin/withdrawals" />
          <div>
            <h1 className="text-xl font-semibold text-dark-100">
              {t('admin.withdrawals.detail.title')} #{detail.id}
            </h1>
            <div className="mt-1 flex items-center gap-2">
              <span className={`rounded px-2 py-0.5 text-xs ${badge.bgColor} ${badge.color}`}>
                {t(badge.labelKey)}
              </span>
              <span className="font-semibold text-dark-100">
                {formatWithCurrency(detail.amount_kopeks / 100, 0)}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-6">
        {/* User Info Section */}
        <div className="rounded-xl border border-dark-700 bg-dark-800 p-4">
          <h3 className="mb-4 font-medium text-dark-200">
            {t('admin.withdrawals.detail.userInfo')}
          </h3>
          <div className="mb-3 rounded-lg border border-accent-500/30 bg-accent-500/10 p-3">
            <div className="mb-1 text-sm text-dark-400">
              {t('admin.withdrawals.detail.requestedAmount')}
            </div>
            <div className="text-lg font-bold text-accent-400">
              {formatWithCurrency(detail.amount_kopeks / 100, 0)}
            </div>
          </div>
          {withdrawalHoldState(detail) === 'held' && (
            <div className="mb-3 rounded-lg border border-warning-500/30 bg-warning-500/10 p-3 text-sm text-warning-400">
              <div className="font-medium">{t('admin.withdrawals.hold.held')}</div>
              <div className="mt-1 text-dark-300">{t('admin.withdrawals.hold.heldHint')}</div>
            </div>
          )}
          {withdrawalHoldState(detail) === 'legacy' && (
            <div className="mb-3 rounded-lg bg-dark-700/50 p-3 text-sm text-dark-300">
              {t('admin.withdrawals.hold.legacy')}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-lg bg-dark-700/50 p-3">
              <div className="mb-1 text-sm text-dark-400">
                {t('admin.withdrawals.detail.username')}
              </div>
              <div className="text-sm font-medium text-dark-200">
                {detail.username ? `@${detail.username}` : detail.first_name || '-'}
              </div>
            </div>
            <div className="rounded-lg bg-dark-700/50 p-3">
              <div className="mb-1 text-sm text-dark-400">
                {t('admin.withdrawals.detail.telegramId')}
              </div>
              <div className="font-mono text-sm font-medium text-dark-200">
                {detail.telegram_id ?? '-'}
              </div>
            </div>
            <div className="rounded-lg bg-dark-700/50 p-3">
              <div className="mb-1 text-sm text-dark-400">
                {t('admin.withdrawals.detail.balance')}
              </div>
              <div className="text-sm font-medium text-dark-200">
                {formatWithCurrency(detail.balance_kopeks / 100)}
              </div>
            </div>
            <div className="rounded-lg bg-dark-700/50 p-3">
              <div className="mb-1 text-sm text-dark-400">
                {t('admin.withdrawals.detail.totalReferrals')}
              </div>
              <div className="text-lg font-medium text-dark-200">{detail.total_referrals}</div>
            </div>
            <div className="rounded-lg bg-dark-700/50 p-3">
              <div className="mb-1 text-sm text-dark-400">
                {t('admin.withdrawals.detail.totalEarnings')}
              </div>
              <div className="text-sm font-medium text-dark-200">
                {formatWithCurrency(detail.total_earnings_kopeks / 100)}
              </div>
            </div>
            <div className="rounded-lg bg-dark-700/50 p-3">
              <div className="mb-1 text-sm text-dark-400">
                {t('admin.withdrawals.detail.createdAt')}
              </div>
              <div className="text-sm font-medium text-dark-200">
                {formatDate(detail.created_at)}
              </div>
            </div>
          </div>
        </div>

        {/* Payment Details Section */}
        <div className="rounded-xl border border-dark-700 bg-dark-800 p-4">
          <h3 className="mb-3 font-medium text-dark-200">
            {t('admin.withdrawals.detail.paymentDetails')}
          </h3>
          <div className="rounded-lg bg-dark-700/50 p-3">
            <p className="whitespace-pre-wrap break-words text-sm text-dark-300">
              {detail.payment_details || t('admin.withdrawals.detail.noPaymentDetails')}
            </p>
          </div>
        </div>

        {/* Risk Analysis Section */}
        <div className="rounded-xl border border-dark-700 bg-dark-800 p-4">
          <h3 className="mb-4 font-medium text-dark-200">
            {t('admin.withdrawals.detail.riskAnalysis')}
          </h3>

          {/* Risk Score Bar */}
          <div className="mb-4">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm text-dark-400">
                  {t('admin.withdrawals.detail.riskScore')}
                </span>
                <span className={`text-lg font-bold ${riskColor.text}`}>{detail.risk_score}</span>
              </div>
              <span
                className={`rounded px-2 py-0.5 text-xs ${riskLevelBadge.bg} ${riskLevelBadge.text}`}
              >
                {t(`admin.withdrawals.detail.riskLevel.${riskLevelKey}`)}
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-dark-700">
              <div
                className={`h-full rounded-full transition-all ${riskColor.bar}`}
                style={{ width: `${Math.min(detail.risk_score, 100)}%` }}
              />
            </div>
          </div>

          {/* Flags */}
          {flags.length > 0 && (
            <div className="mb-4">
              <div className="mb-2 text-sm text-dark-400">
                {t('admin.withdrawals.detail.flags')}
              </div>
              <div className="space-y-1">
                {flags.map((flag, index) => (
                  <div
                    key={index}
                    className="flex items-start gap-2 rounded-lg bg-error-500/10 px-3 py-2"
                  >
                    <WarningIcon className="mt-0.5 h-4 w-4 shrink-0 text-error-400" />
                    <span className="text-sm text-error-300">{flag}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Detailed Breakdown */}
          {riskSections.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {riskSections.map((section) => (
                <div key={section.id} className="rounded-lg bg-dark-700/50 p-3">
                  <div className="mb-2 text-sm font-medium text-dark-300">
                    {t(section.titleKey)}
                  </div>
                  <ul className="space-y-1.5">
                    {section.rows.map((row, index) => (
                      <li key={`${section.id}-${index}`} className="text-xs">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 text-dark-500 [overflow-wrap:anywhere]">
                            {row.label.key
                              ? t(row.label.key, { defaultValue: row.label.fallback })
                              : row.label.fallback}
                          </span>
                          <span className="shrink-0 whitespace-nowrap text-dark-300">
                            {row.kopeks !== undefined
                              ? formatWithCurrency(row.kopeks / 100)
                              : row.count !== undefined
                                ? row.count
                                : null}
                            {row.times !== undefined && (
                              <span className="ml-1 text-dark-500">
                                {t('admin.withdrawals.detail.risk.times', { count: row.times })}
                              </span>
                            )}
                          </span>
                        </div>
                        {row.note && (
                          <div className="mt-0.5 text-[11px] text-warning-400">{row.note}</div>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Admin Comment Section */}
        {detail.admin_comment && (
          <div className="rounded-xl border border-dark-700 bg-dark-800 p-4">
            <h3 className="mb-3 font-medium text-dark-200">
              {t('admin.withdrawals.detail.adminComment')}
            </h3>
            <div className="rounded-lg bg-dark-700/50 p-3">
              <p className="whitespace-pre-wrap text-sm text-dark-300">{detail.admin_comment}</p>
            </div>
          </div>
        )}

        {/* Processed At */}
        {detail.processed_at && (
          <div className="rounded-xl border border-dark-700 bg-dark-800 p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm text-dark-400">
                {t('admin.withdrawals.detail.processedAt')}
              </span>
              <span className="text-sm text-dark-200">{formatDate(detail.processed_at)}</span>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        {detail.status === 'pending' && (canApprove || canReject) && (
          <div className="flex gap-3">
            {canApprove && (
              <button
                onClick={() => void handleApprove()}
                disabled={approveMutation.isPending}
                className="flex-1 rounded-lg bg-success-500 px-4 py-3 font-medium text-white transition-colors hover:bg-success-600 disabled:opacity-50"
              >
                {approveMutation.isPending
                  ? t('admin.withdrawals.detail.approving')
                  : t('admin.withdrawals.detail.approve')}
              </button>
            )}
            {canReject && (
              <button
                onClick={() =>
                  navigate(`/admin/withdrawals/${id}/reject`, {
                    state: {
                      amountKopeks: detail.amount_kopeks,
                      username: detail.username,
                      firstName: detail.first_name,
                    },
                  })
                }
                className="flex-1 rounded-lg bg-error-500 px-4 py-3 font-medium text-white transition-colors hover:bg-error-600"
              >
                {t('admin.withdrawals.detail.reject')}
              </button>
            )}
          </div>
        )}

        {approveError && (
          <p role="alert" className="text-sm text-error-400 [overflow-wrap:anywhere]">
            {approveError}
          </p>
        )}

        {detail.status === 'approved' && canApprove && (
          <div>
            <button
              onClick={() => completeMutation.mutate()}
              disabled={completeMutation.isPending}
              className="w-full rounded-lg bg-accent-500 px-4 py-3 font-medium text-on-accent transition-colors hover:bg-accent-600 disabled:opacity-50"
            >
              {completeMutation.isPending
                ? t('admin.withdrawals.detail.completing')
                : t('admin.withdrawals.detail.complete')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
