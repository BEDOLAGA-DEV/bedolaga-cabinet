import { uiLocale } from '@/utils/uiLocale';
import { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSearchParams, useNavigate } from 'react-router';
import { motion, AnimatePresence } from 'framer-motion';

import { useAuthStore } from '../store/auth';
import { balanceApi } from '../api/balance';
import { subscriptionApi } from '../api/subscription';
import { useCurrency } from '../hooks/useCurrency';
import { API } from '../config/constants';
import type {
  PaginatedResponse,
  Transaction,
  SubscriptionsListResponse,
  SubscriptionStatusResponse,
} from '../types';

import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  CreditCardIcon,
  PlusIcon,
  SubscriptionIcon,
  WalletIcon,
} from '@/components/icons';
import {
  ActionButton,
  ActionLink,
  EmptyState,
  HeroActions,
  HeroCard,
  ListRow,
  PageHeader,
  Section,
} from '@/components/page/PageKit';
import { staggerContainer, staggerItem } from '@/components/motion/transitions';
import { isPaidStatus, isFailedStatus } from '../utils/paymentStatus';
import { transactionTypeLabelKey } from '../utils/transactionType';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import PromoOffersSection from '@/components/PromoOffersSection';

const PREVIEW_COUNT = 5;

export default function Balance() {
  const { t } = useTranslation();
  const refreshUser = useAuthStore((state) => state.refreshUser);
  const queryClient = useQueryClient();
  const { formatAmount, currencySymbol } = useCurrency();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const paymentHandledRef = useRef(false);

  // Fetch balance from API
  const { data: balanceData, refetch: refetchBalance } = useQuery({
    queryKey: ['balance'],
    queryFn: balanceApi.getBalance,
    staleTime: API.BALANCE_STALE_TIME_MS,
    refetchOnMount: 'always',
  });

  // Refresh user data on mount to sync balance in store
  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // Handle payment return from payment gateway
  useEffect(() => {
    if (paymentHandledRef.current) return;

    const paymentStatus = searchParams.get('payment') || searchParams.get('status');

    const normalised = paymentStatus?.toLowerCase() ?? '';
    const isSuccess = isPaidStatus(normalised) || searchParams.get('success') === 'true';
    const isFailed = isFailedStatus(normalised);

    if (isSuccess) {
      paymentHandledRef.current = true;
      navigate('/balance/top-up/result?status=success', { replace: true });
    } else if (isFailed) {
      paymentHandledRef.current = true;
      navigate('/balance/top-up/result?status=failed', { replace: true });
    }
  }, [searchParams, navigate]);

  const [promocode, setPromocode] = useState('');
  const [promocodeLoading, setPromocodeLoading] = useState(false);
  const [promocodeError, setPromocodeError] = useState<string | null>(null);
  const [promocodeSuccess, setPromocodeSuccess] = useState<{
    message: string;
    amount: number;
  } | null>(null);
  const [promoSelectSubs, setPromoSelectSubs] = useState<Array<{
    id: number;
    tariff_name: string;
    days_left: number;
  }> | null>(null);
  const [promoSelectCode, setPromoSelectCode] = useState<string | null>(null);
  const [transactionsPage, setTransactionsPage] = useState(1);
  // Превью пока список не развёрнут: сразу видно последние операции без клика.
  // После «показать все» переходит в постраничный режим (см. transactionsPage) —
  // чтобы не тянуть сотни транзакций одним запросом.
  const [showAllTransactions, setShowAllTransactions] = useState(false);

  const { data: transactions, isLoading } = useQuery<PaginatedResponse<Transaction>>({
    queryKey: ['transactions', transactionsPage],
    queryFn: () => balanceApi.getTransactions({ per_page: 20, page: transactionsPage }),
    placeholderData: (previousData) => previousData,
  });

  const { data: paymentMethods, isLoading: paymentMethodsLoading } = useQuery({
    queryKey: ['payment-methods'],
    queryFn: balanceApi.getPaymentMethods,
  });

  const { data: renewalOptions } = useQuery({
    queryKey: ['renewal-options'],
    queryFn: () => subscriptionApi.getRenewalOptions(),
    staleTime: 5 * 60 * 1000,
  });

  const { data: multiSubData } = useQuery<SubscriptionsListResponse>({
    queryKey: ['subscriptions-list'],
    queryFn: () => subscriptionApi.getSubscriptions(),
    staleTime: 60_000,
  });
  const isMultiTariff = multiSubData?.multi_tariff_enabled ?? false;

  const { data: subscriptionResponse } = useQuery<SubscriptionStatusResponse>({
    queryKey: ['subscription'],
    queryFn: () => subscriptionApi.getSubscription(),
    retry: false,
    staleTime: API.BALANCE_STALE_TIME_MS,
    enabled: !isMultiTariff,
  });

  const minDaysLeft = (() => {
    if (isMultiTariff && multiSubData?.subscriptions?.length) {
      const days = multiSubData.subscriptions
        .filter((s) => s.end_date)
        .map((s) => Math.ceil((new Date(s.end_date!).getTime() - Date.now()) / 86_400_000));
      return days.length ? Math.min(...days) : null;
    }
    if (!isMultiTariff && subscriptionResponse?.subscription) {
      return subscriptionResponse.subscription.days_left;
    }
    return null;
  })();

  // Deferred: only fetch saved cards after payment methods loaded to avoid extra request on first render.
  // The recurrent_enabled flag is cached for 5 min to prevent refetching on every Balance visit.
  const { data: savedCardsData } = useQuery({
    queryKey: ['saved-cards'],
    queryFn: balanceApi.getSavedCards,
    enabled: !!paymentMethods,
    staleTime: 5 * 60 * 1000,
  });

  const handlePromocodeActivate = async (subscriptionId?: number) => {
    const code = subscriptionId ? promoSelectCode || '' : promocode.trim();
    if (!code) return;

    setPromocodeLoading(true);
    setPromocodeError(null);
    setPromocodeSuccess(null);

    try {
      const result = await balanceApi.activatePromocode(code, subscriptionId);

      if (result.error === 'select_subscription' && result.eligible_subscriptions) {
        setPromoSelectSubs(result.eligible_subscriptions);
        setPromoSelectCode(result.code || code);
        return;
      }

      if (result.success) {
        const bonusAmount = (result.balance_after || 0) - (result.balance_before || 0);
        setPromocodeSuccess({
          message: result.bonus_description || t('balance.promocode.success'),
          amount: bonusAmount,
        });
        setTransactionsPage(1);
        setPromocode('');
        setPromoSelectSubs(null);
        setPromoSelectCode(null);
        await refetchBalance();
        await refreshUser();
        queryClient.invalidateQueries({ queryKey: ['transactions'] });
        queryClient.invalidateQueries({ queryKey: ['purchase-options'] });
        queryClient.invalidateQueries({ queryKey: ['subscriptions-list'] });
        queryClient.invalidateQueries({ queryKey: ['subscription'] });
        // Промокод на скидку — сразу показать её блоком ниже.
        queryClient.invalidateQueries({ queryKey: ['active-discount'] });
        queryClient.invalidateQueries({ queryKey: ['promo-offers'] });
      }
    } catch (error: unknown) {
      // Backend returns a structured error: detail = { code, message }. We map
      // the stable machine code to a localized string. (The old contract
      // substring-matched English prose and silently degraded every unmapped
      // code — active_discount_exists, daily_limit, … — to "server error".)
      const axiosError = error as {
        response?: { data?: { detail?: { code?: string } | string } };
      };
      const detail = axiosError.response?.data?.detail;
      const code = typeof detail === 'object' && detail ? detail.code : undefined;
      const knownErrorKeys = [
        'not_found',
        'expired',
        'inactive',
        'not_yet_valid',
        'used',
        'already_used_by_user',
        'active_discount_exists',
        'no_subscription_for_days',
        'subscription_not_found',
        'not_first_purchase',
        'daily_limit',
        'trial_subscription_exists',
        'trial_provisioning_failed',
        'user_not_found',
        'too_many_attempts',
        'server_error',
      ];
      const errorKey = code && knownErrorKeys.includes(code) ? code : 'server_error';
      setPromocodeError(t(`balance.promocode.errors.${errorKey}`));
      setPromoSelectSubs(null);
      setPromoSelectCode(null);
    } finally {
      setPromocodeLoading(false);
    }
  };

  // Превью — только первая страница обрезанная до PREVIEW_COUNT; постраничный
  // режим показывает то, что реально вернул сервер для текущей страницы.
  const visibleTransactions =
    showAllTransactions || transactionsPage > 1
      ? transactions?.items
      : transactions?.items?.slice(0, PREVIEW_COUNT);
  const hasMore = !showAllTransactions && (transactions?.items?.length ?? 0) > PREVIEW_COUNT;

  const renewal30 = renewalOptions?.find((opt) => opt.period_days === 30) ?? null;
  const balanceKopeks = balanceData?.balance_kopeks ?? 0;
  const canRenew = renewal30 !== null && balanceKopeks >= renewal30.price_kopeks;
  const missingRubles = renewal30
    ? Math.max(0, (renewal30.price_kopeks - balanceKopeks) / 100)
    : null;

  const lowForRenewal = renewal30 !== null && minDaysLeft !== null && minDaysLeft < 10;
  const heroTone = lowForRenewal && !canRenew ? 'warning' : 'accent';
  const topUpTo =
    lowForRenewal && !canRenew && missingRubles
      ? `/balance/top-up?amount=${missingRubles.toFixed(2)}`
      : '/balance/top-up';
  const money = (rubles: number, digits?: number) =>
    `${formatAmount(rubles, digits)} ${currencySymbol}`;
  const savedCards = savedCardsData?.cards ?? [];

  return (
    <motion.div
      className="space-y-4"
      variants={staggerContainer}
      initial="initial"
      animate="animate"
    >
      <motion.div variants={staggerItem}>
        <PageHeader title={t('balance.title')} />
      </motion.div>

      {/* Плитка статуса — как на главной: сумма крупно, под ней — хватит ли
          её на продление, и одна главная кнопка. */}
      <motion.div variants={staggerItem}>
        <HeroCard
          tone={heroTone}
          label={t('balance.currentBalance')}
          status={t('balance.currentBalance')}
          big={money(balanceData?.balance_rubles || 0)}
          sub={
            lowForRenewal ? (
              canRenew ? (
                <>
                  {t('balance.renewal.sufficient', 'Хватает для продления на 30 дней')}
                  {renewal30 && renewal30.discount_percent > 0 && (
                    <span className="ml-1 text-dark-400">
                      {t('balance.renewal.discountApplied', '(скидка {{pct}}%)', {
                        pct: renewal30?.discount_percent,
                      })}
                    </span>
                  )}
                </>
              ) : (
                <>
                  {t('balance.renewal.insufficient', 'Для продления на 30 дней не хватает')}{' '}
                  <span className="whitespace-nowrap font-semibold text-warning-400">
                    {money(missingRubles!, 2)}
                  </span>
                </>
              )
            ) : (
              t('balance.hero.hint')
            )
          }
        >
          <HeroActions>
            <ActionLink to={topUpTo} tone={heroTone}>
              <PlusIcon />
              {t('balance.topUp', 'Пополнить')}
            </ActionLink>
          </HeroActions>
        </HeroCard>
      </motion.div>

      {/* Промокод — сразу под балансом: за ним сюда чаще всего и приходят. */}
      <motion.div variants={staggerItem}>
        <Section title={t('balance.promocode.title')} hint={t('balance.promocode.hint')}>
          {/* На телефоне поле во всю ширину, кнопка под ним: рядом с «Активировать»
              подсказка в поле обрезалась посреди слова. */}
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={promocode}
              onChange={(e) => setPromocode(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handlePromocodeActivate()}
              placeholder={t('balance.promocode.placeholder')}
              className="input min-h-12 min-w-0 flex-1 uppercase placeholder:normal-case"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              disabled={promocodeLoading}
            />
            <ActionButton
              kind="neutral"
              className="sm:flex-none"
              onClick={() => handlePromocodeActivate()}
              disabled={!promocode.trim() || promocodeLoading}
              aria-busy={promocodeLoading}
            >
              {promocodeLoading ? t('common.loading') : t('balance.promocode.activate')}
            </ActionButton>
          </div>
          <AnimatePresence mode="wait">
            {promocodeError && (
              <motion.div
                role="alert"
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="mt-3 rounded-xl border border-error-500/30 bg-error-500/10 p-3 text-sm text-error-400"
              >
                {promocodeError}
              </motion.div>
            )}
            {promocodeSuccess && (
              <motion.div
                role="status"
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="mt-3 rounded-xl border border-success-500/30 bg-success-500/10 p-3 text-sm text-success-400"
              >
                <div className="font-medium">{promocodeSuccess.message}</div>
                {promocodeSuccess.amount > 0 && (
                  <div className="mt-1">
                    {t('balance.promocode.balanceAdded', {
                      amount: promocodeSuccess.amount.toFixed(2),
                    })}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
          {promoSelectSubs && promoSelectSubs.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-3 rounded-xl border border-accent-500/30 bg-accent-500/[0.06] p-3"
            >
              <div className="mb-2 text-sm font-medium text-dark-200">
                {t('balance.promocode.selectSubscription', 'К какой подписке применить промокод?')}
              </div>
              {promoSelectSubs.map((sub) => (
                <ListRow
                  key={sub.id}
                  icon={<SubscriptionIcon />}
                  iconTone="accent"
                  title={sub.tariff_name}
                  subtitle={t('balance.promocode.daysLeft', '{{count}} дн.', {
                    count: sub.days_left,
                  })}
                  chevron
                  disabled={promocodeLoading}
                  onClick={() => handlePromocodeActivate(sub.id)}
                />
              ))}
              <button
                type="button"
                onClick={() => {
                  setPromoSelectSubs(null);
                  setPromoSelectCode(null);
                }}
                className="mt-2 text-[13px] font-medium text-dark-400 hover:text-dark-200"
              >
                {t('common.cancel', 'Отмена')}
              </button>
            </motion.div>
          )}
        </Section>
      </motion.div>

      {/* Активная скидка и доступные предложения — тот же блок, что на главной.
          Сам прячется, если показывать нечего. */}
      <motion.div variants={staggerItem} className="empty:hidden">
        <PromoOffersSection />
      </motion.div>

      {/* Автоплатёж с карты — только когда рекуррентные платежи включены в
          админке. Self-animated: появляется после ответа запроса, когда общий
          stagger уже отыграл. */}
      {savedCardsData?.recurrent_enabled && (
        <motion.div variants={staggerItem} initial="initial" animate="animate">
          <Section>
            <ListRow
              to="/balance/saved-cards"
              icon={<CreditCardIcon />}
              iconTone={savedCards.length > 0 ? 'success' : 'accent'}
              title={t('balance.autopay.title')}
              subtitle={
                savedCards.length > 0
                  ? savedCards
                      .map((c) =>
                        c.card_last4
                          ? `${c.card_type || c.title || t('balance.savedCards.card')} •• ${c.card_last4}`
                          : c.title || t('balance.savedCards.card'),
                      )
                      .join(', ')
                  : t('balance.savedCards.noCards')
              }
              trailing={
                savedCards.length > 0 ? (
                  <span className="text-[13px] font-semibold text-success-400">
                    {t('balance.autopay.on')}
                  </span>
                ) : undefined
              }
              chevron
            />
          </Section>
        </motion.div>
      )}

      {/* Payment Methods */}
      {paymentMethodsLoading ? (
        <motion.div variants={staggerItem}>
          <Section>
            <SkeletonGroup>
              <Skeleton className="mb-4 h-5 w-36" />
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-3 py-3">
                  <Skeleton className="h-9 w-9 rounded-xl" />
                  <div className="flex-1">
                    <Skeleton className="mb-2 h-4 w-32" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                </div>
              ))}
            </SkeletonGroup>
          </Section>
        </motion.div>
      ) : (
        paymentMethods &&
        paymentMethods.length > 0 && (
          <motion.div variants={staggerItem}>
            <Section id="top-up" title={t('balance.topUpBalance')}>
              {paymentMethods.map((method) => {
                const methodKey = method.id.toLowerCase().replace(/-/g, '_');
                const translatedName = t(`balance.paymentMethods.${methodKey}.name`, {
                  defaultValue: '',
                });
                const translatedDesc = t(`balance.paymentMethods.${methodKey}.description`, {
                  defaultValue: '',
                });
                const desc = method.description || translatedDesc;

                return (
                  <ListRow
                    key={method.id}
                    icon={<WalletIcon />}
                    iconTone={method.is_available ? 'accent' : undefined}
                    title={method.name || translatedName}
                    subtitle={
                      <>
                        {desc && <span className="block">{desc}</span>}
                        <span className="block tabular-nums text-dark-500">
                          {t('balance.paymentRange', {
                            min: formatAmount(method.min_amount_kopeks / 100, 0),
                            max: formatAmount(method.max_amount_kopeks / 100, 0),
                          })}{' '}
                          {currencySymbol}
                        </span>
                      </>
                    }
                    chevron={method.is_available}
                    disabled={!method.is_available}
                    onClick={() => method.is_available && navigate(`/balance/top-up/${method.id}`)}
                  />
                );
              })}
            </Section>
          </motion.div>
        )
      )}

      {/* Transaction History — превью первых PREVIEW_COUNT сразу видно, «показать
          все» переключает в постраничный режим (транзакций может быть сотни). */}
      <motion.div variants={staggerItem}>
        <Section title={t('balance.transactionHistory')} className="overflow-hidden">
          {isLoading ? (
            <SkeletonGroup className="space-y-3">
              <Skeleton variant="card" count={3} className="h-14" />
            </SkeletonGroup>
          ) : visibleTransactions && visibleTransactions.length > 0 ? (
            <>
              {visibleTransactions.map((tx) => {
                const isZero = tx.amount_rubles === 0;
                const isPositive = tx.amount_rubles > 0;
                const displayAmount = Math.abs(tx.amount_rubles);
                const sign = isZero ? '' : isPositive ? '+' : '−';
                const colorClass = isZero
                  ? 'text-dark-400'
                  : isPositive
                    ? 'text-success-400'
                    : 'text-dark-50';

                return (
                  <ListRow
                    key={tx.id}
                    icon={isPositive ? <ArrowDownIcon /> : <ArrowUpIcon />}
                    iconTone={isPositive ? 'success' : undefined}
                    title={t(transactionTypeLabelKey(tx.type))}
                    // Почта, ник, номер счёта — без пробелов, переносятся где угодно.
                    subtitle={
                      <>
                        <span className="block text-dark-500">
                          {new Date(tx.created_at).toLocaleDateString(uiLocale())}
                        </span>
                        {tx.description && (
                          <span className="line-clamp-2 block" title={tx.description}>
                            {tx.description}
                          </span>
                        )}
                      </>
                    }
                    trailing={
                      <span
                        className={`whitespace-nowrap tabular-nums ${isZero ? 'text-sm font-medium' : 'text-[15px] font-bold'} ${colorClass}`}
                      >
                        {isZero ? (
                          t('subscription.free')
                        ) : (
                          <>
                            {sign}
                            {money(displayAmount)}
                          </>
                        )}
                      </span>
                    }
                  />
                );
              })}

              {hasMore && (
                <ActionButton
                  kind="neutral"
                  className="mt-4 w-full"
                  onClick={() => setShowAllTransactions(true)}
                >
                  {t('balance.showAll', 'Показать все')}
                  <ChevronDownIcon />
                </ActionButton>
              )}

              {showAllTransactions && transactions && transactions.pages > 1 && (
                // Три колонки: «Далее» не уезжает отдельной строкой на всю ширину.
                <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-sm text-dark-500">
                  <ActionButton
                    kind="neutral"
                    onClick={() => setTransactionsPage((prev) => Math.max(1, prev - 1))}
                    disabled={transactions.page <= 1}
                  >
                    {t('common.back')}
                  </ActionButton>
                  <div className="whitespace-nowrap text-center tabular-nums">
                    {t('balance.page', {
                      current: transactions.page,
                      total: transactions.pages,
                    })}
                  </div>
                  <ActionButton
                    kind="neutral"
                    onClick={() =>
                      setTransactionsPage((prev) =>
                        transactions.pages ? Math.min(transactions.pages, prev + 1) : prev + 1,
                      )
                    }
                    disabled={transactions.page >= transactions.pages}
                  >
                    {t('common.next')}
                  </ActionButton>
                </div>
              )}
            </>
          ) : (
            <EmptyState icon={<WalletIcon />}>{t('balance.noTransactions')}</EmptyState>
          )}
        </Section>
      </motion.div>
    </motion.div>
  );
}
