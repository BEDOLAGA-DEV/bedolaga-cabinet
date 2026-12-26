import { uiLocale } from '@/utils/uiLocale';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { promoApi, type LoyaltyTierInfo } from '../api/promo';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { StarIcon } from '@/components/icons';
import { periodLabel } from '@/utils/periodLabel';

export default function Info() {
  const { t } = useTranslation();

  const { data: loyaltyData, isLoading: loyaltyLoading } = useQuery({
    queryKey: ['loyalty-tiers'],
    queryFn: promoApi.getLoyaltyTiers,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const getStatusBadge = (tier: LoyaltyTierInfo) => {
    if (tier.is_current) {
      return (
        <span className="rounded-full bg-accent-500/15 px-2.5 py-1 text-xs font-medium text-accent-400">
          {t('info.statusCurrent')}
        </span>
      );
    }
    if (tier.is_achieved) {
      return (
        <span className="rounded-full bg-success-500/15 px-2.5 py-1 text-xs font-medium text-success-400">
          {t('info.statusAchieved')}
        </span>
      );
    }
    return (
      <span className="rounded-full bg-dark-600 px-2 py-1 text-xs font-medium text-dark-400">
        {t('info.statusLocked')}
      </span>
    );
  };

  const hasAnyDiscount = (tier: LoyaltyTierInfo) => {
    return (
      tier.server_discount_percent > 0 ||
      tier.traffic_discount_percent > 0 ||
      tier.device_discount_percent > 0 ||
      Object.keys(tier.period_discounts).length > 0
    );
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat(uiLocale(), {
      style: 'currency',
      currency: 'RUB',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const chip = 'rounded-full px-2.5 py-1 text-xs text-dark-200';

  return (
    <div className="space-y-6">
      {/* Заголовок */}
      <h1 className="text-[22px] font-extrabold tracking-[-0.02em] text-dark-50 sm:text-[28px]">
        {t('info.loyalty')}
      </h1>

      {/* Контент */}
      {loyaltyLoading ? (
        <SkeletonGroup className="space-y-3">
          <Skeleton variant="card" count={3} className="h-16" />
        </SkeletonGroup>
      ) : !loyaltyData || loyaltyData.tiers.length === 0 ? (
        <div className="py-8 text-center text-dark-400">{t('info.noLoyaltyTiers')}</div>
      ) : (
        <div className="space-y-6">
          {/* Прогресс — крупной плиткой, как на главной. */}
          <div className="bento-card p-5 sm:p-6">
            <div className="flex items-center gap-2 text-sm font-medium text-dark-300">
              <StarIcon className="h-4 w-4 text-accent-400" />
              {t('info.yourProgress')}
            </div>
            <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
              <div className="min-w-0">
                <div className="text-xs text-dark-400">{t('info.totalSpent')}</div>
                <div className="mt-1 text-4xl font-semibold leading-none tracking-tight text-dark-50">
                  {formatCurrency(loyaltyData.current_spent_rubles)}
                </div>
              </div>
              <div className="min-w-0 text-right">
                <div className="text-xs text-dark-400">{t('info.currentStatus')}</div>
                {loyaltyData.current_tier_name ? (
                  <div className="mt-1 truncate text-lg font-semibold text-accent-400">
                    {loyaltyData.current_tier_name}
                  </div>
                ) : (
                  <div className="mt-1 text-sm font-medium text-dark-300">
                    {t('info.noStatusYet')}
                  </div>
                )}
              </div>
            </div>

            {loyaltyData.next_tier_name && loyaltyData.next_tier_threshold_rubles ? (
              <div className="mt-5">
                <div
                  className="h-2 overflow-hidden rounded-full"
                  style={{ background: 'var(--bc-chip)' }}
                >
                  <div
                    className="h-full rounded-full bg-accent-500 transition-all duration-500"
                    style={{ width: `${Math.min(100, loyaltyData.progress_percent)}%` }}
                  />
                </div>
                <div className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm text-dark-400">
                  <span>
                    {t('info.nextStatus')}:{' '}
                    <span className="text-dark-100">{loyaltyData.next_tier_name}</span>
                  </span>
                  <span>
                    {t('info.toNextStatus')}:{' '}
                    <span className="text-dark-100">
                      {formatCurrency(
                        Math.max(
                          0,
                          loyaltyData.next_tier_threshold_rubles - loyaltyData.current_spent_rubles,
                        ),
                      )}
                    </span>
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-4 text-sm font-medium text-success-400">
                {t('info.allStatusesAchieved')}
              </div>
            )}
          </div>

          {/* Уровни — одним списком с разделителями. */}
          <div className="bc-tariff-list">
            {loyaltyData.tiers.map((tier) => (
              <div
                key={tier.id}
                className={`bc-tariff-row ${tier.is_current ? 'is-on' : ''} ${
                  !tier.is_current && !tier.is_achieved ? 'opacity-80' : ''
                }`}
              >
                {/* Левая группа сжимается, плашка статуса — нет. */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                        tier.is_current
                          ? 'bg-accent-500/15 text-accent-400'
                          : tier.is_achieved
                            ? 'bg-success-500/15 text-success-400'
                            : 'text-dark-400'
                      }`}
                      style={
                        tier.is_current || tier.is_achieved
                          ? undefined
                          : { background: 'var(--bc-chip)' }
                      }
                    >
                      <StarIcon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-semibold text-dark-50 [overflow-wrap:anywhere]">
                        {tier.name}
                      </h4>
                      <p className="text-sm text-dark-400">
                        {t('info.threshold')}: {formatCurrency(tier.threshold_rubles)}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0">{getStatusBadge(tier)}</span>
                </div>

                {hasAnyDiscount(tier) ? (
                  <div className="mt-3 flex flex-wrap gap-1.5 sm:pl-[3.25rem]">
                    {tier.server_discount_percent > 0 && (
                      <span className={chip} style={{ background: 'var(--bc-chip)' }}>
                        {t('info.serverDiscount')} −{tier.server_discount_percent}%
                      </span>
                    )}
                    {tier.traffic_discount_percent > 0 && (
                      <span className={chip} style={{ background: 'var(--bc-chip)' }}>
                        {t('info.trafficDiscount')} −{tier.traffic_discount_percent}%
                      </span>
                    )}
                    {tier.device_discount_percent > 0 && (
                      <span className={chip} style={{ background: 'var(--bc-chip)' }}>
                        {t('info.deviceDiscount')} −{tier.device_discount_percent}%
                      </span>
                    )}
                    {Object.entries(tier.period_discounts).map(([days, percent]) => (
                      <span key={days} className={chip} style={{ background: 'var(--bc-chip)' }}>
                        {periodLabel(t, { days: Number(days) })}{' '}
                        <span className="text-success-400">−{percent}%</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="mt-2 text-sm text-dark-500 sm:pl-[3.25rem]">
                    {t('info.noDiscounts')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
