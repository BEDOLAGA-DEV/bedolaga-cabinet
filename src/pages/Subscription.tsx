import { useAuthStore } from '@/store/auth';
import { useSubscriptionMirror } from '@/hooks/useSubscriptionMirror';
import { MirrorSelector } from '@/components/connection/MirrorSelector';
import { hasUnknownManagedTraffic } from '@/utils/trafficAccounting';
import ManagedTrafficSummary from '@/components/subscription/ManagedTrafficSummary';
import { uiLocale } from '@/utils/uiLocale';
import { useState, useEffect, useRef, useCallback, useMemo, type ReactNode } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useParams } from 'react-router';
import { subscriptionApi } from '../api/subscription';
import TrafficProgressBar from '../components/dashboard/TrafficProgressBar';
import { useTrafficZone } from '../hooks/useTrafficZone';
import { formatTraffic } from '../utils/formatTraffic';
import { getGlassColors } from '../utils/glassTheme';
import { copyToClipboard } from '../utils/clipboard';
import { useTheme } from '../hooks/useTheme';
import { useCloseOnSuccessNotification } from '../store/successNotification';
import PurchaseCTAButton from '../components/subscription/PurchaseCTAButton';
import { planTitle, showsAddonOptions } from '../utils/legacySubscription';
import {
  CalendarIcon,
  CheckIcon,
  CopyIcon,
  DevicesIcon,
  DownloadIcon,
  PlusIcon,
  RefreshIcon,
  ShuffleIcon,
  SubscriptionIcon,
} from '../components/icons';
import { useHaptic } from '../platform';
import { resolveConnectionUrlForUi } from '../utils/connectionLink';
import { getFlagEmoji } from '../utils/subscriptionHelpers';
import Twemoji from '@/lib/twemoji';
import { AutopayToggle } from '../components/subscription/manage/AutopayToggle';
import FocusAnchor from '../components/FocusAnchor';
import { DailyPausePanel } from '../components/subscription/manage/DailyPausePanel';
import {
  canReissueLink,
  ReissueLinkButton,
} from '../components/subscription/manage/ReissueLinkButton';
import { DeviceCards as DevicesPanel } from '../components/subscription/manage/DeviceCards';
import { RecurringPanels } from '../components/subscription/manage/RecurringPanels';
import { DeviceTopupSheet } from '../components/subscription/sheets/DeviceTopupSheet';
import { DeviceReductionSheet } from '../components/subscription/sheets/DeviceReductionSheet';
import { TrafficTopupSheet } from '../components/subscription/sheets/TrafficTopupSheet';
import { ServerManagementSheet } from '../components/subscription/sheets/ServerManagementSheet';
import { DeleteSubscriptionSheet } from '../components/subscription/sheets/DeleteSubscriptionSheet';
import { PageSkeleton, Skeleton } from '@/components/ui/skeleton';
import { safeLocal } from '../utils/safeStorage';
import {
  ActionButton,
  ActionLink,
  EmptyState,
  HeroCard,
  ListRow,
  PageHeader,
  ProgressBar,
  Section,
  SectionLink,
} from '@/components/page/PageKit';
import { homeKind, homeState } from '@/components/dashboard/home/homeState';
import { DayDots, litDots } from '@/components/brand/DayDots';
import { subscriptionActions } from '@/components/subscription/subscriptionActions';

export default function Subscription() {
  const userId = useAuthStore((state) => state.user?.id);
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { subscriptionId: subIdParam } = useParams<{ subscriptionId?: string }>();
  const subscriptionId = subIdParam ? parseInt(subIdParam, 10) : undefined;
  const { isDark } = useTheme();
  const g = getGlassColors(isDark);
  const haptic = useHaptic();
  const [copied, setCopied] = useState(false);
  const [showDeleteSheet, setShowDeleteSheet] = useState(false);

  // Device/traffic topup state
  const [showDeviceTopup, setShowDeviceTopup] = useState(false);
  const [devicesToAdd, setDevicesToAdd] = useState(1);
  const [showDeviceReduction, setShowDeviceReduction] = useState(false);
  const [targetDeviceLimit, setTargetDeviceLimit] = useState<number>(1);
  const [showTrafficTopup, setShowTrafficTopup] = useState(false);
  const [selectedTrafficPackage, setSelectedTrafficPackage] = useState<number | null>(null);
  const [showServerManagement, setShowServerManagement] = useState(false);
  const [selectedServersToUpdate, setSelectedServersToUpdate] = useState<string[]>([]);

  // Traffic refresh state
  const [trafficRefreshCooldown, setTrafficRefreshCooldown] = useState(0);

  // Revoke (reissue) cooldown state
  const [trafficData, setTrafficData] = useState<{
    traffic_used_gb: number;
    traffic_used_percent: number;
    is_unlimited: boolean;
    traffic_accounting_mode?: 'legacy' | 'managed';
    traffic_remaining_gb?: number | null;
    base_traffic_remaining_gb?: number | null;
    next_traffic_refresh_at?: string | null;
  } | null>(null);

  // Detect multi-tariff mode from cached subscriptions-list
  const { data: multiSubData } = useQuery({
    queryKey: ['subscriptions-list'],
    queryFn: () => subscriptionApi.getSubscriptions(),
    staleTime: 60_000,
  });
  const isMultiTariff = multiSubData?.multi_tariff_enabled ?? false;

  const { data: subscriptionResponse, isLoading } = useQuery({
    queryKey: ['subscription', subscriptionId, userId],
    queryFn: () => subscriptionApi.getSubscription(subscriptionId),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const { data: connectionLink, isLoading: isConnectionLinkLoading } = useQuery({
    queryKey: ['connection-link', subscriptionId, userId],
    queryFn: () => subscriptionApi.getConnectionLink(subscriptionId),
    retry: false,
    staleTime: 0,
  });

  // Extract subscription from response (null if no subscription)
  const subscription = subscriptionResponse?.subscription ?? null;
  const canonicalConnectionUrl = useMemo(
    () =>
      resolveConnectionUrlForUi({
        mode: connectionLink?.connect_mode,
        happSchemeLink: connectionLink?.happ_scheme_link,
        displayLink: connectionLink?.display_link,
        subscriptionUrl: connectionLink?.subscription_url,
        happCryptLink: connectionLink?.happ_cryptolink,
        happCryptoLink: connectionLink?.happ_crypto_link,
        happLink: connectionLink?.happ_link,
        fallbackUrl: isConnectionLinkLoading ? null : (subscription?.subscription_url ?? null),
      }),
    [
      connectionLink?.connect_mode,
      connectionLink?.display_link,
      connectionLink?.happ_cryptolink,
      connectionLink?.happ_crypto_link,
      connectionLink?.happ_link,
      connectionLink?.happ_scheme_link,
      connectionLink?.subscription_url,
      isConnectionLinkLoading,
      subscription?.subscription_url,
    ],
  );
  const shouldHideConnectionLink =
    subscription?.hide_subscription_link || connectionLink?.hide_link;

  const mirrorSelection = useSubscriptionMirror(
    connectionLink,
    canonicalConnectionUrl,
    Boolean(subscription?.hide_subscription_link),
  );
  const displayedConnectionUrl = mirrorSelection.url;
  // Traffic zone (theme-aware) — called unconditionally at top level
  const usedPercent = trafficData?.traffic_used_percent ?? subscription?.traffic_used_percent ?? 0;
  const zone = useTrafficZone(usedPercent);

  // Purchase options (needed for balance_kopeks in device/traffic/server management)
  const purchaseOptionsQuery = useQuery({
    queryKey: ['purchase-options', subscriptionId],
    queryFn: () => subscriptionApi.getPurchaseOptions(subscriptionId),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const purchaseOptions = purchaseOptionsQuery.data;

  const isTariffsMode = purchaseOptions?.sales_mode === 'tariffs';

  // Devices query
  // Счётчик подключённых устройств в шапке. Сам список живёт в <DevicesPanel>
  // и ходит по тому же ключу, так что второго запроса не возникает.
  const { data: devicesData } = useQuery({
    queryKey: ['devices', subscriptionId],
    queryFn: () => subscriptionApi.getDevices(subscriptionId),
    enabled: !!subscription,
  });

  // Pause subscription mutation
  // Auto-close all modals/forms when success notification appears
  const handleCloseAllModals = useCallback(() => {
    setShowDeviceTopup(false);
    setShowDeviceReduction(false);
    setShowTrafficTopup(false);
    setShowServerManagement(false);
  }, []);
  useCloseOnSuccessNotification(handleCloseAllModals);

  // (device price + purchase moved into <DeviceTopupSheet>)
  // (device reduction info + mutation moved into <DeviceReductionSheet>)

  // (traffic packages + purchase moved into <TrafficTopupSheet>)
  // (countries query + update mutation moved into <ServerManagementSheet>)

  // Traffic refresh mutation
  const refreshTrafficMutation = useMutation({
    mutationFn: () => subscriptionApi.refreshTraffic(subscriptionId),
    onSuccess: (data) => {
      setTrafficData({
        traffic_used_gb: data.traffic_used_gb,
        traffic_used_percent: data.traffic_used_percent,
        is_unlimited: data.is_unlimited,
        traffic_accounting_mode: data.traffic_accounting_mode,
        traffic_remaining_gb: data.traffic_remaining_gb,
        base_traffic_remaining_gb: data.base_traffic_remaining_gb,
        next_traffic_refresh_at: data.next_traffic_refresh_at,
      });
      safeLocal.setItem(`traffic_refresh_ts_${subscriptionId ?? 'default'}`, Date.now().toString());
      if (data.rate_limited && data.retry_after_seconds) {
        setTrafficRefreshCooldown(data.retry_after_seconds);
      } else {
        setTrafficRefreshCooldown(30);
      }
      queryClient.invalidateQueries({ queryKey: ['subscription', subscriptionId] });
    },
    onError: (error: {
      response?: { status?: number; headers?: { get?: (key: string) => string } };
    }) => {
      if (error.response?.status === 429) {
        const retryAfter = error.response.headers?.get?.('Retry-After');
        setTrafficRefreshCooldown(retryAfter ? parseInt(retryAfter, 10) : 30);
      }
    },
  });

  // Track if we've already triggered auto-refresh this session
  const hasAutoRefreshed = useRef(false);

  // Cooldown timer for traffic refresh
  useEffect(() => {
    if (trafficRefreshCooldown <= 0) return;
    const timer = setInterval(() => {
      setTrafficRefreshCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [trafficRefreshCooldown]);

  // Auto-refresh traffic on mount (with 30s caching)
  useEffect(() => {
    if (!subscription) return;
    if (hasAutoRefreshed.current) return;
    hasAutoRefreshed.current = true;

    const lastRefresh = safeLocal.getItem(`traffic_refresh_ts_${subscriptionId ?? 'default'}`);
    const now = Date.now();
    const cacheMs = 30 * 1000;

    if (lastRefresh && now - parseInt(lastRefresh, 10) < cacheMs) {
      const elapsed = now - parseInt(lastRefresh, 10);
      const remaining = Math.ceil((cacheMs - elapsed) / 1000);
      if (remaining > 0) {
        setTrafficRefreshCooldown(remaining);
      }
      return;
    }

    refreshTrafficMutation.mutate();
  }, [subscription, refreshTrafficMutation, subscriptionId]);

  const copyUrl = () => {
    if (displayedConnectionUrl) {
      void copyToClipboard(displayedConnectionUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  // In multi-tariff mode without a specific subscription ID, redirect to list
  if (isMultiTariff && !subscriptionId && !isLoading) {
    return <Navigate to="/subscriptions" replace />;
  }

  if (isLoading) {
    return (
      <PageSkeleton leading={1} titleWidth="w-48">
        <Skeleton variant="card" className="h-64" />
        <Skeleton variant="card" count={2} className="h-20" />
      </PageSkeleton>
    );
  }

  if (!subscription && subscriptionId) {
    return (
      <div className="mx-auto max-w-lg p-4 text-center">
        <div
          className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full text-dark-300"
          style={{ background: 'var(--bc-chip)' }}
        >
          <SubscriptionIcon className="h-7 w-7" />
        </div>
        <h2 className="mb-2 text-xl font-bold text-dark-50">
          {t('subscription.notFound', 'Подписка не найдена')}
        </h2>
        <p className="mb-4 text-sm text-dark-50/60">
          {t('subscription.notFoundDesc', 'Возможно, подписка была удалена или не существует')}
        </p>
        <button
          onClick={() => navigate('/subscriptions')}
          className="rounded-xl bg-accent-500 px-6 py-2.5 text-sm font-medium text-on-accent"
        >
          {t('subscription.backToList', 'Мои подписки')}
        </button>
      </div>
    );
  }

  const pageTitle =
    isMultiTariff && subscription?.tariff_name ? subscription.tariff_name : t('subscription.title');
  const backTo = isMultiTariff ? '/subscriptions' : '/';

  if (!subscription) {
    return (
      <div className="space-y-4">
        <PageHeader title={pageTitle} back={backTo} />
        <Section>
          <EmptyState icon={<SubscriptionIcon />}>{t('subscription.noSubscription')}</EmptyState>
        </Section>
        <PurchaseCTAButton
          subscription={subscription}
          isMultiTariff={isMultiTariff}
          isTariffsMode={isTariffsMode}
        />
      </div>
    );
  }

  const unknownTraffic = hasUnknownManagedTraffic(subscription, trafficData);
  const usedGb = trafficData?.traffic_used_gb ?? subscription.traffic_used_gb;
  const isUnlimited = (trafficData?.is_unlimited ?? false) || subscription.traffic_limit_gb === 0;
  const connectedDevices = devicesData?.total ?? 0;
  const isAtDeviceLimit =
    subscription.device_limit > 0 && connectedDevices >= subscription.device_limit;

  // Плитка статуса — та же, что на главной: состояние, тон и крупное число
  // решаются в homeState, здесь только кнопки управления.
  const kind = homeKind(subscription);
  const tone = homeState(subscription, {
    trialAvailable: false,
    atDeviceLimit: isAtDeviceLimit,
  }).tone;
  const statusText =
    subscription.status === 'disabled'
      ? t('subscription.pause.suspended')
      : t(`home.status.${kind}`);
  const endDate = formatLongDate(subscription.end_date);

  let big: string;
  let sub: string;
  if (kind === 'expired') {
    big = t('home.big.paused');
    sub = t('home.sub.endedOn', { date: endDate });
  } else if (kind === 'limited') {
    big = t('home.big.trafficOut');
    sub = t('subscription.trafficLimitedDescription');
  } else {
    big =
      subscription.days_left >= 1
        ? t('home.big.days', { count: subscription.days_left })
        : t('home.big.hours', { count: Math.max(1, subscription.hours_left) });
    sub = [
      t('home.sub.until', { date: endDate }),
      subscription.is_trial
        ? t('subscription.trialInfo.description')
        : subscription.autopay_enabled
          ? t('home.sub.autopayOn')
          : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  const actions = subscriptionActions(subscription, { isMultiTariff, isTariffsMode });
  const canConnect = Boolean(subscription.subscription_url) && kind !== 'expired';
  const canBuyDevices = showsAddonOptions(subscription);
  // Главная кнопка по состоянию: кончается или кончилась — продлить, кончился
  // трафик — сменить тариф, иначе — подключить устройство.
  const primary: 'renew' | 'switch' | 'connect' | null =
    (kind === 'expiring' || kind === 'expired') && actions.renew
      ? 'renew'
      : kind === 'limited' && actions.switchTariff
        ? 'switch'
        : canConnect
          ? 'connect'
          : actions.renew
            ? 'renew'
            : null;

  const connect = () => {
    if (isAtDeviceLimit) {
      haptic.notification('error');
      document.getElementById('devices')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    haptic.impact('medium');
    navigate(subscriptionId ? `/connection?sub=${subscriptionId}` : '/connection');
  };
  const buyDevices = () => {
    haptic.impact('light');
    setShowDeviceTopup(true);
    requestAnimationFrame(() =>
      document.getElementById('addons')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    );
  };

  const secondary: ReactNode[] = [];
  if (primary !== 'renew' && actions.renew)
    secondary.push(
      <ActionLink key="renew" kind="neutral" to={actions.renew.to}>
        <CalendarIcon />
        {t(actions.renew.label)}
      </ActionLink>,
    );
  if (primary !== 'switch' && actions.switchTariff)
    secondary.push(
      <ActionLink key="switch" kind="neutral" to={actions.switchTariff.to}>
        <ShuffleIcon />
        {t(actions.switchTariff.label)}
      </ActionLink>,
    );
  if (canBuyDevices && kind !== 'expired')
    secondary.push(
      <ActionButton key="devices" kind="neutral" onClick={buyDevices}>
        <PlusIcon />
        {t('subscription.additionalOptions.buyDevices')}
      </ActionButton>,
    );
  if (primary !== 'connect' && canConnect)
    secondary.push(
      <ActionButton key="connect" kind="neutral" onClick={connect}>
        <DevicesIcon />
        {t('dashboard.connectDevice')}
      </ActionButton>,
    );

  return (
    <div className="space-y-4">
      <PageHeader title={pageTitle} back={backTo} />

      <HeroCard
        tone={tone}
        label={statusText}
        dots={
          <DayDots
            lit={litDots(subscription.days_left, subscription.hours_left)}
            variant={kind === 'expired' ? 'off' : kind === 'limited' ? 'dim' : 'live'}
          />
        }
        status={statusText}
        meta={planTitle(subscription, t)}
        big={big}
        sub={sub}
      >
        {primary && (
          <div className="mt-5" data-onboarding="connect-devices">
            {primary === 'connect' ? (
              <ActionButton
                kind="main"
                className="w-full"
                onClick={connect}
                aria-disabled={isAtDeviceLimit}
              >
                <DevicesIcon />
                {t('dashboard.connectDevice')}
              </ActionButton>
            ) : primary === 'renew' && actions.renew ? (
              <ActionLink tone={tone} className="w-full" to={actions.renew.to}>
                <CalendarIcon />
                {t(actions.renew.label)}
              </ActionLink>
            ) : actions.switchTariff ? (
              <ActionLink tone={tone} className="w-full" to={actions.switchTariff.to}>
                <ShuffleIcon />
                {t(actions.switchTariff.label)}
              </ActionLink>
            ) : null}
          </div>
        )}
        {primary === 'connect' && (
          <p className="mt-2 text-[13px] text-dark-400">
            {subscription.device_limit === 0
              ? t('dashboard.devicesConnectedUnlimited', { used: connectedDevices })
              : t('dashboard.devicesOfMax', {
                  used: connectedDevices,
                  max: subscription.device_limit,
                })}
            {isAtDeviceLimit && (
              <span className="text-warning-400"> · {t('dashboard.deviceLimitReached')}</span>
            )}
          </p>
        )}
        {secondary.length > 0 && (
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 sm:[&>*:last-child:nth-child(odd)]:col-span-full">
            {secondary}
          </div>
        )}
      </HeroCard>

      {/* ─── Subscription URL ─── */}
      {displayedConnectionUrl && !shouldHideConnectionLink && (
        <Section title={t('subscription.linkSection')}>
          <div className="flex flex-wrap gap-2">
            <MirrorSelector selection={mirrorSelection} />
            {/* Ссылка и кнопка копирования — одно поле: кнопка внутри, справа. */}
            <div className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-2xl border border-dark-700/40 bg-dark-800/40 py-1.5 pl-4 pr-1.5">
              <code
                className="min-w-0 flex-1 truncate whitespace-nowrap font-mono text-[12px] text-dark-300"
                title={displayedConnectionUrl}
              >
                {displayedConnectionUrl}
              </code>
              <button
                type="button"
                onClick={copyUrl}
                className={`flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[13px] font-semibold transition-colors ${
                  copied
                    ? 'bg-success-500/15 text-success-400'
                    : 'bg-[var(--bc-chip)] text-dark-100 hover:text-dark-50'
                }`}
                aria-label={t('subscription.copyLink')}
                title={t('subscription.copyLink')}
              >
                {copied ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
              </button>
            </div>
          </div>
          {canReissueLink(subscription) && (
            <div className="mt-4 border-t border-dark-700/40 pt-4">
              <ReissueLinkButton subscription={subscription} subscriptionId={subscriptionId} />
            </div>
          )}
        </Section>
      )}

      {/* ─── Traffic ─── */}
      <Section
        title={t('subscription.traffic')}
        action={
          <SectionLink
            onClick={() => refreshTrafficMutation.mutate()}
            disabled={refreshTrafficMutation.isPending || trafficRefreshCooldown > 0}
          >
            <span className="inline-flex items-center gap-1.5">
              <RefreshIcon className="h-3.5 w-3.5" spinning={refreshTrafficMutation.isPending} />
              {trafficRefreshCooldown > 0 ? `${trafficRefreshCooldown}s` : t('common.refresh')}
            </span>
          </SectionLink>
        }
      >
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[22px] font-extrabold tracking-[-0.02em] text-dark-50 tabular-nums">
            {unknownTraffic ? '—' : formatTraffic(usedGb)}
          </span>
          <span className="text-[13px] text-dark-400 tabular-nums">
            {isUnlimited
              ? t('home.tile.trafficUnlimited')
              : t('home.tile.trafficLimit', {
                  limit: formatTraffic(subscription.traffic_limit_gb),
                })}
          </span>
        </div>
        {!unknownTraffic && !isUnlimited && (
          <div className="mt-3">
            <TrafficProgressBar
              usedGb={usedGb}
              limitGb={subscription.traffic_limit_gb}
              percent={usedPercent}
              isUnlimited={isUnlimited}
              compact
            />
          </div>
        )}
        {subscription.traffic_reset_mode && subscription.traffic_reset_mode !== 'NO_RESET' && (
          <p className="mt-2 text-[13px] text-dark-400">
            {t(`subscription.trafficReset.${subscription.traffic_reset_mode}`)}
          </p>
        )}
        <ManagedTrafficSummary subscription={subscription} refreshed={trafficData} />

        {/* ─── Purchased Traffic Packages ─── */}
        {subscription.traffic_purchases && subscription.traffic_purchases.length > 0 && (
          <div className="mt-4 border-t border-dark-700/40 pt-4">
            <div className="mb-1 text-[13px] font-medium text-dark-400">
              {t('subscription.purchasedTraffic')}
            </div>
            {subscription.traffic_purchases.map((purchase) => (
              <div key={purchase.id} className="py-2">
                <ListRow
                  icon={<DownloadIcon />}
                  iconTone="accent"
                  title={`${purchase.traffic_gb} ${t('common.units.gb')}`}
                  subtitle={
                    <>
                      {t('subscription.accounting.packageExpires')}:{' '}
                      {new Date(purchase.expires_at).toLocaleDateString(uiLocale())}
                      {subscription.traffic_accounting_mode === 'managed' &&
                        typeof purchase.remaining_gb === 'number' &&
                        Number.isFinite(purchase.remaining_gb) &&
                        purchase.remaining_gb >= 0 && (
                          <span className="block text-dark-300">
                            {t('subscription.accounting.packageRemaining', {
                              amount: formatTraffic(purchase.remaining_gb),
                            })}
                          </span>
                        )}
                    </>
                  }
                  trailing={
                    <span
                      className={`text-[13px] font-semibold ${purchase.days_remaining === 0 ? 'text-error-400' : 'text-dark-300'}`}
                    >
                      {purchase.days_remaining === 0
                        ? t('subscription.expired')
                        : t('subscription.days', { count: purchase.days_remaining })}
                    </span>
                  }
                />
                <div className="mt-2">
                  <ProgressBar percent={purchase.progress_percent} />
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* ─── Autopay ─── */}
      <FocusAnchor id="autopay">
        <AutopayToggle
          subscription={subscription}
          subscriptionId={subscriptionId}
          accentColor={zone.mainHex}
          offColor={g.textGhost}
          surface={{ background: g.innerBg, border: g.innerBorder }}
        />
      </FocusAnchor>
      <RecurringPanels subscription={subscription} subscriptionId={subscriptionId} />

      {/* Daily Subscription Pause */}
      {subscription.is_daily && !subscription.is_trial && (
        <Section>
          <DailyPausePanel subscription={subscription} subscriptionId={subscriptionId} />
        </Section>
      )}

      {/* Additional Options: devices, traffic, locations */}
      {canBuyDevices && (
        <Section id="addons" title={t('subscription.additionalOptions.title')}>
          <div className="space-y-3">
            <DeviceTopupSheet
              open={showDeviceTopup}
              onOpen={() => setShowDeviceTopup(true)}
              onClose={() => setShowDeviceTopup(false)}
              subscription={subscription}
              subscriptionId={subscriptionId}
              devicesToAdd={devicesToAdd}
              onDevicesToAddChange={setDevicesToAdd}
              purchaseOptions={purchaseOptions}
              isDark={isDark}
            />
            <DeviceReductionSheet
              open={showDeviceReduction}
              onOpen={() => setShowDeviceReduction(true)}
              onClose={() => setShowDeviceReduction(false)}
              subscriptionPresent
              subscriptionId={subscriptionId}
              targetDeviceLimit={targetDeviceLimit}
              onTargetDeviceLimitChange={setTargetDeviceLimit}
              isDark={isDark}
            />
            {subscription.traffic_limit_gb > 0 && (
              <TrafficTopupSheet
                open={showTrafficTopup}
                onOpen={() => setShowTrafficTopup(true)}
                onClose={() => setShowTrafficTopup(false)}
                subscription={subscription}
                subscriptionId={subscriptionId}
                selectedTrafficPackage={selectedTrafficPackage}
                onSelectedTrafficPackageChange={setSelectedTrafficPackage}
                purchaseOptions={purchaseOptions}
                isDark={isDark}
              />
            )}
            {/* Server Management - only in classic mode */}
            {!isTariffsMode && (
              <ServerManagementSheet
                open={showServerManagement}
                onOpen={() => setShowServerManagement(true)}
                onClose={() => setShowServerManagement(false)}
                subscription={subscription}
                subscriptionId={subscriptionId}
                selectedServers={selectedServersToUpdate}
                onSelectedServersChange={setSelectedServersToUpdate}
                purchaseOptions={purchaseOptions}
                isDark={isDark}
              />
            )}
          </div>
        </Section>
      )}

      {/* ─── Locations ─── */}
      {subscription.servers && subscription.servers.length > 0 && (
        <Section title={t('subscription.locationsLabel')}>
          <div className="flex flex-wrap gap-2">
            {subscription.servers.map((server) => (
              <span
                key={server.uuid}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-xl bg-dark-800/60 px-3 text-[13px] font-medium text-dark-200"
              >
                {server.country_code && <span>{getFlagEmoji(server.country_code)}</span>}
                <Twemoji tag="span" options={{ className: 'twemoji', folder: 'svg', ext: '.svg' }}>
                  {server.name}
                </Twemoji>
              </span>
            ))}
          </div>
        </Section>
      )}

      {/* Reissue — когда ссылка скрыта, перевыпуск живёт отдельной карточкой. */}
      {canReissueLink(subscription) && !(displayedConnectionUrl && !shouldHideConnectionLink) && (
        <Section>
          <ReissueLinkButton subscription={subscription} subscriptionId={subscriptionId} />
        </Section>
      )}

      {/* My Devices Section */}
      {/* Без внешней карточки: каждое устройство уже карточка, вложенность лишняя. */}
      <FocusAnchor id="devices" className="scroll-mt-24 px-1">
        <DevicesPanel subscription={subscription} subscriptionId={subscriptionId} />
      </FocusAnchor>

      {/* Delete expired subscription */}
      {isMultiTariff &&
        !subscription.is_active &&
        !subscription.is_trial &&
        !subscription.is_limited && (
          <DeleteSubscriptionSheet
            subscriptionId={subscription.id}
            open={showDeleteSheet}
            onOpen={() => setShowDeleteSheet(true)}
            onClose={() => setShowDeleteSheet(false)}
            textSecondary={g.textSecondary}
            onDeleted={() => {
              queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
              navigate('/subscriptions', { replace: true });
            }}
          />
        )}
    </div>
  );
}

function formatLongDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(uiLocale(), {
    day: 'numeric',
    month: 'long',
    year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  });
}
