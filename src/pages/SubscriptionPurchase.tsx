import { resolvePayHotTarget } from '@/utils/payhotRecurring';
import { resolveCisPayTarget } from '@/utils/cispayRecurring';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { subscriptionApi } from '../api/subscription';
import { WebBackButton } from '../components/WebBackButton';
import { getGlassColors } from '../utils/glassTheme';
import { useTheme } from '../hooks/useTheme';
import type { Tariff, ClassicPurchaseOptions } from '../types';
import { useCloseOnSuccessNotification } from '../store/successNotification';
import { SwitchTariffSheet } from '../components/subscription/sheets/SwitchTariffSheet';
import { TariffPurchaseForm } from '../components/subscription/purchase/TariffPurchaseForm';
import { canOpenTariffSwitch, needsTariff } from '../utils/legacySubscription';
import { TariffPickerGrid } from '../components/subscription/purchase/TariffPickerGrid';
import { TariffPickerLite } from '../components/subscription/purchase/TariffPickerLite';
import { TariffCopyChoiceSheet } from '../components/subscription/purchase/TariffCopyChoiceSheet';
import { formatLiteDate } from '@/utils/liteDate';
import { useLiteMode } from '../hooks/useLiteMode';
import { ClassicPurchaseWizard } from '../components/subscription/purchase/ClassicPurchaseWizard';
import { ExclamationIcon, SparklesIcon } from '@/components/icons';
import { PageSkeleton, Skeleton } from '@/components/ui/skeleton';

export default function SubscriptionPurchase() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const subscriptionId = searchParams.get('subscriptionId')
    ? parseInt(searchParams.get('subscriptionId')!, 10)
    : undefined;
  const { isDark } = useTheme();
  const g = getGlassColors(isDark);
  // Витрина тарифов в двух видах. Обработчики и данные общие, различается
  // только подача; что делает нажатие — решает tariffAction() внутри обеих.
  const { lite } = useLiteMode();
  const TariffPicker = lite ? TariffPickerLite : TariffPickerGrid;

  // Subscription query (shares cache with /subscription page)
  const { data: subscriptionResponse, isLoading } = useQuery({
    queryKey: ['subscription', subscriptionId],
    queryFn: () => subscriptionApi.getSubscription(subscriptionId),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const subscription = subscriptionResponse?.subscription ?? null;

  // Purchase options
  const {
    data: purchaseOptions,
    isLoading: optionsLoading,
    isError: optionsError,
    refetch: refetchOptions,
  } = useQuery({
    queryKey: ['purchase-options', subscriptionId],
    queryFn: () => subscriptionApi.getPurchaseOptions(subscriptionId),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // Sales mode detection
  const isTariffsMode = purchaseOptions?.sales_mode === 'tariffs';
  const classicOptions = !isTariffsMode ? (purchaseOptions as ClassicPurchaseOptions) : null;
  const tariffs =
    isTariffsMode && purchaseOptions && 'tariffs' in purchaseOptions ? purchaseOptions.tariffs : [];

  // Multi-tariff: check via subscriptions list query
  const { data: multiSubData } = useQuery({
    queryKey: ['subscriptions-list'],
    queryFn: () => subscriptionApi.getSubscriptions(),
    staleTime: 60_000,
  });
  const isMultiTariff = multiSubData?.multi_tariff_enabled ?? false;
  // Бэкенд с копиями тарифа: купленный тариф можно купить ещё раз и перейти на него сменой.
  const copiesEnabled = Boolean(
    isTariffsMode &&
      purchaseOptions &&
      'tariff_copies_enabled' in purchaseOptions &&
      purchaseOptions.tariff_copies_enabled,
  );

  // (active promo discount + applyPromoDiscount live in usePromoDiscount;
  //  consumed directly by the sub-components, not threaded as props)

  // (classic-mode state moved into <ClassicPurchaseWizard>)

  // Tariffs mode state
  const [selectedTariff, setSelectedTariff] = useState<Tariff | null>(null);
  const [showTariffPurchase, setShowTariffPurchase] = useState(false);
  // Тариф уже есть: окно «продлить имеющуюся или купить ещё одну» и ответ «ещё одну».
  const [copyChoiceTariff, setCopyChoiceTariff] = useState<Tariff | null>(null);
  const [buyAsCopy, setBuyAsCopy] = useState(false);
  // (selectedTariffPeriod / customDays / customTrafficGb / useCustomDays /
  //  useCustomTraffic moved into <TariffPurchaseForm>; form remounts with
  //  fresh state via key=tariff.id when the parent picks a new tariff)

  // (tariffPurchaseRef moved into <TariffPurchaseForm>; switch-modal ref
  //  moved into <SwitchTariffSheet>)

  // Tariff switch
  const [switchTariffId, setSwitchTariffId] = useState<number | null>(null);

  // Auto-close all modals on success notification
  const handleCloseAllModals = () => {
    // setShowPurchaseForm moved into <ClassicPurchaseWizard>'s own useCloseOnSuccessNotification
    setShowTariffPurchase(false);
    setSwitchTariffId(null);
    setCopyChoiceTariff(null);
    setBuyAsCopy(false);

    setSelectedTariff(null);
    // (selectedTariffPeriod lives inside <TariffPurchaseForm> now; unmount clears it)
  };
  useCloseOnSuccessNotification(handleCloseAllModals);

  // (switch preview query + switchTariffMutation moved into <SwitchTariffSheet>)

  // (tariffPurchaseMutation moved into <TariffPurchaseForm>)
  // (auto-scroll effects: switch-modal into <SwitchTariffSheet>,
  //  tariff-purchase into <TariffPurchaseForm>)

  // (classic-mode helpers moved into <ClassicPurchaseWizard>)

  if (isLoading || optionsLoading) {
    return (
      <PageSkeleton leading={1} titleWidth="w-56">
        <Skeleton variant="card" className="h-32" />
        <Skeleton variant="card" count={2} className="h-40" />
      </PageSkeleton>
    );
  }

  if (optionsError || (!purchaseOptions && !optionsLoading)) {
    return (
      <div className="space-y-6">
        <h1 className="text-[22px] font-extrabold tracking-[-0.02em] text-dark-50 sm:text-[28px]">
          {t('subscription.extend')}
        </h1>
        <div
          className="rounded-3xl p-6 text-center"
          style={{
            background: g.cardBg,
            border: `1px solid ${g.cardBorder}`,
          }}
        >
          <p className="mb-4 text-dark-300">
            {t('subscription.loadError', 'Не удалось загрузить варианты подписки')}
          </p>
          <button
            onClick={() => refetchOptions()}
            className="rounded-xl bg-accent-500 px-6 py-2 text-sm font-medium text-on-accent transition-colors hover:bg-accent-600"
          >
            {t('common.retry')}
          </button>
        </div>
      </div>
    );
  }

  const isScopedSwitch =
    isTariffsMode &&
    subscriptionId === subscription?.id &&
    canOpenTariffSwitch(subscription) &&
    !(
      purchaseOptions &&
      'subscription_on_free_tariff' in purchaseOptions &&
      purchaseOptions.subscription_on_free_tariff
    );

  if (isScopedSwitch && subscription && !showTariffPurchase) {
    return (
      <div className="space-y-6">
        <header className="flex items-start gap-3">
          <WebBackButton to={`/subscriptions/${subscription.id}`} />
          <div className="min-w-0">
            <h1 className="text-[22px] font-extrabold tracking-[-0.02em] text-dark-50 sm:text-[28px]">
              {t('subscription.switchTariff.title')}
            </h1>
            <p className="mt-2 break-words text-sm text-dark-400">
              {t('subscription.switchTariff.sourceContext', { name: subscription.tariff_name })}
              {!subscription.is_daily && subscription.end_date && (
                <span className="mt-1 block">
                  {t('subscription.switchTariff.validUntil', {
                    date: formatLiteDate(subscription.end_date),
                  })}
                </span>
              )}
            </p>
          </div>
        </header>
        <div
          className="relative overflow-hidden rounded-3xl p-[14px] sm:px-7 sm:py-6"
          style={{ background: g.cardBg, border: `1px solid ${g.cardBorder}`, boxShadow: g.shadow }}
        >
          {switchTariffId === null ? (
            <>
              <p className="mb-5 text-sm text-dark-400">
                {t('subscription.switchTariff.chooseHint')}
              </p>
              {tariffs.some(
                (tariff) =>
                  tariff.id !== subscription.tariff_id && (copiesEnabled || !tariff.is_purchased),
              ) ? (
                <TariffPicker
                  tariffs={tariffs.filter(
                    (tariff) =>
                      tariff.id !== subscription.tariff_id &&
                      (copiesEnabled || !tariff.is_purchased),
                  )}
                  subscription={subscription}
                  purchaseOptions={purchaseOptions}
                  isTariffsMode={isTariffsMode}
                  isMultiTariff={isMultiTariff}
                  subscriptionId={subscriptionId}
                  switchSelection
                  onSelectTariff={(tariff) => setSwitchTariffId(tariff.id)}
                  onSwitchTariff={setSwitchTariffId}
                />
              ) : (
                <p className="py-4 text-sm text-dark-400">
                  {t('subscription.switchTariff.noAlternatives')}
                </p>
              )}
            </>
          ) : (
            <SwitchTariffSheet
              open
              tariffId={switchTariffId}
              subscriptionId={subscriptionId}
              subscription={subscription}
              tariffs={tariffs}
              onClose={() => setSwitchTariffId(null)}
              onExpiredFallback={(tariff) => {
                setSelectedTariff(tariff);
                setShowTariffPurchase(true);
              }}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <WebBackButton
          to={subscriptionId ? `/subscriptions/${subscriptionId}` : '/subscriptions'}
        />
        <h1 className="text-[22px] font-extrabold tracking-[-0.02em] text-dark-50 sm:text-[28px]">
          {needsTariff(subscription)
            ? t('subscription.cta.moveToTariff')
            : isTariffsMode && subscriptionId && canOpenTariffSwitch(subscription)
              ? t('subscription.switchTariff.title')
              : isMultiTariff && !subscriptionId
                ? t('subscription.newTariff', 'Новый тариф')
                : !isMultiTariff && subscription?.is_daily && !subscription?.is_trial
                  ? t('subscription.switchTariff.title')
                  : subscription && !subscription.is_trial
                    ? t('subscription.extend')
                    : t('subscription.getSubscription')}
        </h1>
      </div>

      {/* Tariffs Section */}
      {isTariffsMode && tariffs.length > 0 && (
        <div
          className="relative overflow-hidden rounded-3xl p-[14px] sm:px-7 sm:py-6"
          style={{
            background: g.cardBg,
            border: `1px solid ${g.cardBorder}`,
            boxShadow: g.shadow,
          }}
        >
          {/* Trial upgrade prompt — hidden when expired banner is active */}
          {subscription?.is_trial &&
            !(
              isTariffsMode &&
              purchaseOptions &&
              'subscription_is_expired' in purchaseOptions &&
              purchaseOptions.subscription_is_expired
            ) && (
              <div
                className="mb-6 rounded-[14px] p-4"
                style={{
                  background:
                    'linear-gradient(135deg, rgba(255,184,0,0.08), rgba(var(--color-accent-400),0.06))',
                  border: '1px solid rgba(255,184,0,0.15)',
                }}
              >
                <div className="flex items-start gap-3">
                  <div
                    className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-[10px]"
                    style={{
                      background: 'rgba(255,184,0,0.12)',
                      color: 'rgb(var(--color-urgent-400))',
                    }}
                  >
                    <SparklesIcon className="h-4 w-4" />
                  </div>
                  <div>
                    <div
                      className="text-sm font-semibold"
                      style={{ color: 'rgb(var(--color-urgent-400))' }}
                    >
                      {t('subscription.trialUpgrade.title')}
                    </div>
                    <div className="mt-1 text-[12px] text-dark-400">
                      {t('subscription.trialUpgrade.description')}
                    </div>
                  </div>
                </div>
              </div>
            )}

          {/* Expired subscription notice */}
          {isTariffsMode &&
            purchaseOptions &&
            'subscription_is_expired' in purchaseOptions &&
            purchaseOptions.subscription_is_expired && (
              <div
                className="mb-6 rounded-[14px] p-4"
                style={{
                  background: 'linear-gradient(135deg, rgba(255,59,92,0.08), rgba(255,184,0,0.06))',
                  border: '1px solid rgba(255,59,92,0.15)',
                }}
              >
                <div className="flex items-start gap-3">
                  <div
                    className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-[10px]"
                    style={{
                      background: 'rgba(255,59,92,0.12)',
                      color: 'rgb(var(--color-critical-500))',
                    }}
                  >
                    <ExclamationIcon className="h-4 w-4" />
                  </div>
                  <div>
                    <div
                      className="text-sm font-semibold"
                      style={{ color: 'rgb(var(--color-critical-500))' }}
                    >
                      {t('subscription.expiredBanner.title')}
                    </div>
                    <div className="mt-1 text-[12px] text-dark-400">
                      {t('subscription.expiredBanner.selectTariff')}
                    </div>
                  </div>
                </div>
              </div>
            )}

          {/* Старая подписка (куплена в классике, тарифа нет): тариф надевается на неё же */}
          {needsTariff(subscription) && (
            <div className="mb-6 rounded-xl border border-accent-500/30 bg-accent-500/10 p-4">
              <div className="mb-2 font-medium text-accent-400">
                {t('subscription.legacy.selectTariffTitle')}
              </div>
              <div className="text-sm text-dark-300">
                {t('subscription.legacy.selectTariffDescription')}
              </div>
              <div className="mt-2 text-xs text-dark-500">
                {t('subscription.legacy.currentSubContinues')}
              </div>
            </div>
          )}

          {/* Switch Tariff Preview Modal */}
          <SwitchTariffSheet
            open={switchTariffId !== null}
            tariffId={switchTariffId}
            subscriptionId={subscriptionId}
            tariffs={tariffs}
            onClose={() => setSwitchTariffId(null)}
            onExpiredFallback={(tariff) => {
              setSelectedTariff(tariff);
              setShowTariffPurchase(true);
            }}
          />

          {!showTariffPurchase ? (
            <TariffPicker
              tariffs={tariffs}
              subscription={subscription}
              purchaseOptions={purchaseOptions}
              isTariffsMode={isTariffsMode}
              isMultiTariff={isMultiTariff}
              subscriptionId={subscriptionId}
              onSelectTariff={(tariff) => {
                setBuyAsCopy(false);
                setSelectedTariff(tariff);
                setShowTariffPurchase(true);
              }}
              onSwitchTariff={(tariffId) => setSwitchTariffId(tariffId)}
              onChooseCopy={setCopyChoiceTariff}
            />
          ) : (
            selectedTariff && (
              /* Tariff Purchase Form (extracted into its own component) */
              <TariffPurchaseForm
                key={`${selectedTariff.id}:${buyAsCopy}`}
                asCopy={buyAsCopy}
                payhotPurchaseEnabled={purchaseOptions?.payhot_recurrent_enabled === true}
                payhotMethods={purchaseOptions?.payhot_recurrent_methods ?? []}
                payhotSubscriptionId={
                  buyAsCopy
                    ? undefined
                    : resolvePayHotTarget(
                        subscriptionId,
                        subscription,
                        selectedTariff.id,
                        isMultiTariff,
                      )
                }
                cispaySubscriptionId={
                  buyAsCopy
                    ? undefined
                    : resolveCisPayTarget(
                        subscriptionId,
                        subscription,
                        selectedTariff.id,
                        isMultiTariff,
                      )
                }
                tariff={selectedTariff}
                subscriptionId={buyAsCopy ? undefined : subscriptionId}
                balanceKopeks={purchaseOptions?.balance_kopeks}
                sbpPurchaseEnabled={
                  isTariffsMode &&
                  purchaseOptions !== undefined &&
                  'platega_recurrent_enabled' in purchaseOptions &&
                  purchaseOptions.platega_recurrent_enabled === true
                }
                lavaPurchaseEnabled={
                  isTariffsMode &&
                  purchaseOptions !== undefined &&
                  'lava_recurrent_enabled' in purchaseOptions &&
                  purchaseOptions.lava_recurrent_enabled === true
                }
                cispayPurchaseEnabled={
                  purchaseOptions !== undefined &&
                  'cispay_recurrent_enabled' in purchaseOptions &&
                  purchaseOptions.cispay_recurrent_enabled === true
                }
                casheraPurchaseEnabled={
                  isTariffsMode &&
                  purchaseOptions !== undefined &&
                  'cashera_recurrent_enabled' in purchaseOptions &&
                  purchaseOptions.cashera_recurrent_enabled === true
                }
                onBack={() => {
                  setShowTariffPurchase(false);
                  setSelectedTariff(null);
                  setBuyAsCopy(false);
                }}
              />
            )
          )}

          {/* Монтируется только открытым: витрина без купленных тарифов его не платит. */}
          {copyChoiceTariff && (
            <TariffCopyChoiceSheet
              tariff={copyChoiceTariff}
              subscriptions={multiSubData?.subscriptions}
              onClose={() => setCopyChoiceTariff(null)}
              onBuyAnother={(tariff) => {
                setCopyChoiceTariff(null);
                setBuyAsCopy(true);
                setSelectedTariff(tariff);
                setShowTariffPurchase(true);
              }}
            />
          )}
        </div>
      )}

      {/* Purchase/Extend Section - Classic Mode */}
      {classicOptions && classicOptions.periods.length > 0 && (
        <ClassicPurchaseWizard
          classicOptions={classicOptions}
          subscription={subscription}
          subscriptionId={subscriptionId}
        />
      )}

      {/* No options available fallback */}
      {purchaseOptions &&
        !optionsLoading &&
        !(isTariffsMode && tariffs.length > 0) &&
        !(classicOptions && classicOptions.periods.length > 0) && (
          <div
            className="rounded-3xl p-6 text-center"
            style={{
              background: g.cardBg,
              border: `1px solid ${g.cardBorder}`,
            }}
          >
            <p className="mb-4 text-dark-300">
              {t('subscription.noOptionsAvailable', 'Нет доступных вариантов подписки')}
            </p>
            <button
              onClick={() => refetchOptions()}
              className="rounded-xl bg-accent-500 px-6 py-2 text-sm font-medium text-on-accent transition-colors hover:bg-accent-600"
            >
              {t('common.retry')}
            </button>
          </div>
        )}
    </div>
  );
}
