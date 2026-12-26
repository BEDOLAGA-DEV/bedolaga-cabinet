import { usePermissionStore } from '@/store/permissions';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';
import { campaignsApi, type CampaignListItem, type CampaignBonusType } from '../api/campaigns';
import {
  PlusIcon,
  EditIcon,
  TrashIcon,
  CheckIcon,
  XIcon,
  ChartIcon,
  BackIcon,
  CampaignIcon,
  BoltIcon,
  UserPlusIcon,
  BanknotesIcon,
} from '../components/icons';
import { StatCard } from '../components/stats';
import { usePlatform } from '../platform/hooks/usePlatform';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { Skeleton, SkeletonGroup } from '../components/ui/skeleton';
import { getLocalizedApiErrorMessage } from '../utils/api-error-display';

const PAGE_SIZE = 50;

// Bonus type labels and colors
const bonusTypeConfig: Record<
  CampaignBonusType,
  { labelKey: string; color: string; bgColor: string }
> = {
  balance: {
    labelKey: 'admin.campaigns.bonusType.balance',
    color: 'text-success-400',
    bgColor: 'bg-success-500/20',
  },
  subscription: {
    labelKey: 'admin.campaigns.bonusType.subscription',
    color: 'text-accent-400',
    bgColor: 'bg-accent-500/20',
  },
  tariff: {
    labelKey: 'admin.campaigns.bonusType.tariff',
    color: 'text-accent-400',
    bgColor: 'bg-accent-500/20',
  },
  none: {
    labelKey: 'admin.campaigns.bonusType.none',
    color: 'text-dark-400',
    bgColor: 'bg-dark-500/20',
  },
};

// Locale mapping for formatting
const localeMap: Record<string, string> = { ru: 'ru-RU', en: 'en-US', zh: 'zh-CN', fa: 'fa-IR' };

// Format number as rubles
const formatRubles = (kopeks: number) => {
  const locale = localeMap[i18n.language] || 'ru-RU';
  return (
    (kopeks / 100).toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: 2 }) +
    ' ₽'
  );
};

// Main Component
export default function AdminCampaigns() {
  const canEdit = usePermissionStore((state) => state.hasPermission('campaigns:edit'));
  const canViewStats = usePermissionStore((state) => state.hasPermission('campaigns:stats'));
  const canCreate = usePermissionStore((state) => state.hasPermission('campaigns:create'));
  const canDelete = usePermissionStore((state) => state.hasPermission('campaigns:delete'));
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { capabilities } = usePlatform();

  const [deleteConfirm, setDeleteConfirm] = useState<CampaignListItem | null>(null);
  const deleteDialogRef = useFocusTrap<HTMLDivElement>(deleteConfirm !== null, {
    onEscape: () => closeDeleteDialog(),
  });

  // Queries
  const {
    data: campaignsData,
    isLoading,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ['admin-campaigns'],
    queryFn: ({ pageParam = 0 }) => campaignsApi.getCampaigns(true, pageParam, PAGE_SIZE),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((sum, p) => sum + p.campaigns.length, 0);
      return loaded < lastPage.total ? loaded : undefined;
    },
  });

  const { data: overview } = useQuery({
    queryKey: ['admin-campaigns-overview'],
    queryFn: () => campaignsApi.getOverview(),
  });

  // Mutations
  const deleteMutation = useMutation({
    mutationFn: campaignsApi.deleteCampaign,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-campaigns'] });
      queryClient.invalidateQueries({ queryKey: ['admin-campaigns-overview'] });
      setDeleteConfirm(null);
    },
  });

  const toggleMutation = useMutation({
    mutationFn: campaignsApi.toggleCampaign,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-campaigns'] });
    },
  });

  // Separate from the card toggle so a failure here is shown only in the dialog.
  const deactivateMutation = useMutation({
    mutationFn: campaignsApi.toggleCampaign,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-campaigns'] });
      queryClient.invalidateQueries({ queryKey: ['admin-campaigns-overview'] });
      setDeleteConfirm(null);
    },
  });

  const openDeleteDialog = (campaign: CampaignListItem) => {
    deleteMutation.reset();
    deactivateMutation.reset();
    setDeleteConfirm(campaign);
  };

  const closeDeleteDialog = () => {
    setDeleteConfirm(null);
    deleteMutation.reset();
    deactivateMutation.reset();
  };

  // The backend refuses to delete a campaign that already has registrations.
  const deleteBlocked = (deleteConfirm?.registrations_count ?? 0) > 0;
  const dialogError = deleteMutation.isError
    ? getLocalizedApiErrorMessage(deleteMutation.error, t('admin.campaigns.confirm.deleteError'), t)
    : deactivateMutation.isError
      ? getLocalizedApiErrorMessage(
          deactivateMutation.error,
          t('admin.campaigns.confirm.deactivateError'),
          t,
        )
      : null;

  const campaigns = campaignsData?.pages.flatMap((p) => p.campaigns) ?? [];

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          {/* Show back button only on web, not in Telegram Mini App */}
          {!capabilities.hasBackButton && (
            <button
              onClick={() => navigate('/admin')}
              className="bc-back flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-dark-700 bg-dark-800 transition-colors hover:border-dark-600"
            >
              <BackIcon />
            </button>
          )}
          <div>
            <h1 className="text-xl font-semibold text-dark-100">{t('admin.campaigns.title')}</h1>
            <p className="text-sm text-dark-400">{t('admin.campaigns.subtitle')}</p>
          </div>
        </div>
        {canCreate && (
          <button
            onClick={() => navigate('/admin/campaigns/create')}
            className="flex items-center justify-center gap-2 rounded-lg bg-accent-500 px-4 py-2 text-on-accent transition-colors hover:bg-accent-600"
          >
            <PlusIcon />
            {t('admin.campaigns.createButton')}
          </button>
        )}
      </div>

      {/* Overview */}
      {overview && (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard
            label={t('admin.campaigns.overview.totalCampaigns')}
            value={overview.total}
            icon={<CampaignIcon className="h-5 w-5" />}
            tone="neutral"
          />
          <StatCard
            label={t('admin.campaigns.overview.active')}
            value={overview.active}
            icon={<BoltIcon className="h-5 w-5" />}
            tone="success"
          />
          <StatCard
            label={t('admin.campaigns.overview.registrations')}
            value={overview.total_registrations}
            icon={<UserPlusIcon className="h-5 w-5" />}
            tone="accent"
          />
          <StatCard
            label={t('admin.campaigns.overview.bonusesIssued')}
            value={formatRubles(overview.total_balance_issued_kopeks)}
            icon={<BanknotesIcon className="h-5 w-5" />}
            tone="success"
          />
        </div>
      )}

      {/* Campaigns List */}
      {isLoading ? (
        <SkeletonGroup className="space-y-3">
          <Skeleton variant="card" count={3} className="h-16" />
        </SkeletonGroup>
      ) : campaigns.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-dark-400">{t('admin.campaigns.noData')}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {campaigns.map((campaign: CampaignListItem) => (
            <div
              key={campaign.id}
              className={`rounded-xl border bg-dark-800 p-4 transition-colors ${
                campaign.is_active ? 'border-dark-700' : 'border-dark-700/50 opacity-60'
              }`}
            >
              {/* Как у промокодов: на телефоне название, чипы и кнопки — отдельными
                  строками. В одну строку с четырьмя кнопками название сжималось до
                  «Осен…», а чип партнёра налезал на кнопки. */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="min-w-0 flex-1">
                  <h3 className="mb-2 font-medium text-dark-100 [overflow-wrap:anywhere]">
                    {campaign.name}
                  </h3>
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    <span
                      className={`rounded px-2 py-0.5 text-xs ${bonusTypeConfig[campaign.bonus_type].bgColor} ${bonusTypeConfig[campaign.bonus_type].color}`}
                    >
                      {t(bonusTypeConfig[campaign.bonus_type].labelKey)}
                    </span>
                    {campaign.partner_name && (
                      <span className="max-w-full rounded bg-purple-500/20 px-2 py-0.5 text-xs text-purple-400 [overflow-wrap:anywhere]">
                        {campaign.partner_name}
                      </span>
                    )}
                    {!campaign.is_active && (
                      <span className="rounded bg-dark-600 px-2 py-0.5 text-xs text-dark-400">
                        {t('admin.campaigns.table.inactive')}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-dark-400">
                    <span className="w-full font-mono text-xs break-all">
                      ?start={campaign.start_parameter}
                    </span>
                    <span>
                      {t('admin.campaigns.table.registrations', {
                        count: campaign.registrations_count,
                      })}
                    </span>
                    <span>
                      {t('admin.campaigns.table.revenue', {
                        amount: formatRubles(campaign.total_revenue_kopeks),
                      })}
                    </span>
                    <span>
                      {t('admin.campaigns.table.conversion', { rate: campaign.conversion_rate })}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 border-t border-dark-700 pt-3 sm:border-0 sm:pt-0">
                  {/* Stats */}
                  {canViewStats && (
                    <button
                      onClick={() => navigate(`/admin/campaigns/${campaign.id}/stats`)}
                      className="flex flex-1 justify-center rounded-lg bg-dark-700 p-2 text-dark-300 transition-colors hover:bg-dark-600 hover:text-dark-100 sm:flex-none"
                      title={t('admin.campaigns.table.statistics')}
                    >
                      <ChartIcon />
                    </button>
                  )}

                  {/* Toggle Active */}
                  <button
                    onClick={() => toggleMutation.mutate(campaign.id)}
                    className={`flex flex-1 justify-center rounded-lg p-2 transition-colors sm:flex-none ${
                      campaign.is_active
                        ? 'bg-success-500/20 text-success-400 hover:bg-success-500/30'
                        : 'bg-dark-700 text-dark-400 hover:bg-dark-600'
                    }`}
                    title={
                      campaign.is_active
                        ? t('admin.campaigns.table.deactivate')
                        : t('admin.campaigns.table.activate')
                    }
                  >
                    {campaign.is_active ? <CheckIcon /> : <XIcon />}
                  </button>

                  {/* Edit */}
                  {canEdit && (
                    <button
                      onClick={() => navigate(`/admin/campaigns/${campaign.id}/edit`)}
                      className="flex flex-1 justify-center rounded-lg bg-dark-700 p-2 text-dark-300 transition-colors hover:bg-dark-600 hover:text-dark-100 sm:flex-none"
                      title={t('admin.campaigns.table.edit')}
                    >
                      <EditIcon />
                    </button>
                  )}

                  {/* Delete */}
                  {canDelete && (
                    <button
                      onClick={() => openDeleteDialog(campaign)}
                      className="flex flex-1 justify-center rounded-lg bg-dark-700 p-2 text-dark-300 transition-colors hover:bg-error-500/20 hover:text-error-400 sm:flex-none"
                      title={t('admin.campaigns.table.delete')}
                      aria-label={t('admin.campaigns.table.delete')}
                    >
                      <TrashIcon />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}

          {/* Load more */}
          {hasNextPage && (
            <button
              onClick={() => fetchNextPage()}
              disabled={isFetchingNextPage}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-dark-700 bg-dark-800 py-3 text-sm font-medium text-dark-300 transition-colors hover:border-dark-600 hover:text-dark-100 disabled:opacity-50"
            >
              {isFetchingNextPage ? (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-dark-500 border-t-accent-500" />
              ) : (
                t('admin.campaigns.loadMore', 'Load more')
              )}
            </button>
          )}
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteConfirm !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-dark-950/60"
            onClick={closeDeleteDialog}
            aria-hidden="true"
          />
          <div
            ref={deleteDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="campaign-delete-title"
            aria-describedby="campaign-delete-text"
            tabIndex={-1}
            className="relative w-full max-w-sm rounded-2xl bg-dark-800 p-6"
          >
            <h3 id="campaign-delete-title" className="mb-2 text-lg font-semibold text-dark-100">
              {deleteBlocked
                ? t('admin.campaigns.confirm.blockedTitle')
                : t('admin.campaigns.confirm.deleteTitle')}
            </h3>
            <div id="campaign-delete-text" className="space-y-2 text-sm text-dark-400">
              {deleteBlocked ? (
                <>
                  <p>
                    {t('admin.campaigns.confirm.blockedText', {
                      count: deleteConfirm.registrations_count,
                    })}
                  </p>
                  <p>
                    {deleteConfirm.is_active
                      ? t('admin.campaigns.confirm.blockedDeactivateHint')
                      : t('admin.campaigns.confirm.blockedAlreadyInactive')}
                  </p>
                </>
              ) : (
                <p>{t('admin.campaigns.confirm.deleteText')}</p>
              )}
            </div>
            {dialogError && (
              <p role="alert" className="mt-3 text-sm text-error-400">
                {dialogError}
              </p>
            )}
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button type="button" onClick={closeDeleteDialog} className="btn-secondary">
                {deleteBlocked
                  ? t('admin.campaigns.confirm.close')
                  : t('admin.campaigns.confirm.cancel')}
              </button>
              {deleteBlocked ? (
                canEdit &&
                deleteConfirm.is_active && (
                  <button
                    type="button"
                    onClick={() => deactivateMutation.mutate(deleteConfirm.id)}
                    disabled={deactivateMutation.isPending}
                    className="btn-primary"
                  >
                    {t('admin.campaigns.confirm.deactivate')}
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => deleteMutation.mutate(deleteConfirm.id)}
                  disabled={deleteMutation.isPending}
                  className="btn-danger"
                >
                  {t('admin.campaigns.confirm.delete')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
