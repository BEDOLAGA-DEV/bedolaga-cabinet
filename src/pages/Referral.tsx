import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useNavigate } from 'react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { referralApi, type ReferralEarning } from '../api/referral';
import type { ReferralDaysTargetOption, ReferralTerms } from '../types';
import { usePlatform } from '../platform';
import { copyToClipboard } from '../utils/clipboard';
import { brandingApi } from '../api/branding';
import { partnerApi } from '../api/partners';
import { withdrawalApi } from '../api/withdrawals';
import { getLocalizedApiErrorMessage } from '../utils/api-error-display';
import { refreshAfterWithdrawalChange } from '../utils/withdrawalRefresh';
import { CampaignCard } from '../components/partner/CampaignCard';
import { useCurrency } from '../hooks/useCurrency';
import { StatCard } from '@/components/stats';
import { PageSkeleton, Skeleton } from '@/components/ui/skeleton';
import {
  ActionButton,
  buttonClass,
  EmptyState,
  HeroActions,
  HeroCard,
  IconChip,
  ListRow,
  PageHeader,
  Section,
  StatTile,
} from '@/components/page/PageKit';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BanknotesIcon,
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  ExclamationIcon,
  GiftIcon,
  LinkIcon,
  PartnerIcon,
  PercentIcon,
  ShareIcon,
  TelegramIcon,
  UserPlusIcon,
  UsersIcon,
  WalletIcon,
} from '@/components/icons';

function getWithdrawalStatusBadge(status: string): string {
  switch (status) {
    case 'completed':
      return 'badge-success';
    case 'approved':
      return 'badge-info';
    case 'pending':
      return 'badge-warning';
    case 'rejected':
    case 'cancelled':
      return 'badge-error';
    default:
      return 'badge-neutral';
  }
}

/**
 * The rank line under the programme terms, or null when there is nothing to say.
 *
 * Three states, and only two of them produce text: no rank reached yet, and a
 * rank with a next step ahead. A partner standing on the TOP rank has no next
 * step — rendering an empty paragraph for them left a stray margin on the one
 * screen that should read as "you are done climbing".
 *
 * Under `chain` there are no ranks at all, so nothing is shown: the server sends
 * tier_current_level = null there, and a naive check would tell every single user
 * "no rank reached yet" about a concept that does not exist in their programme.
 *
 * Exported for tests: the decision is worth checking on its own, without
 * mounting the whole page.
 */
/**
 * Programme terms under the `levels` scheme.
 *
 * Exported so the card can be tested on its own: mounting the whole Referral page
 * needs a dozen mocks, and the part worth checking is this one — whether the card
 * states which mode is in force and marks the level the viewer is actually on.
 */
/**
 * What the user chose: the form of the reward and where the days land.
 *
 * Rendered only for the parts an administrator allowed — a control that changes
 * nothing promises an influence it does not have. Each option shows whether it is
 * the one in force, because a settings screen that does not say what is selected
 * makes people guess.
 *
 * Exported for tests: mounting the whole page needs a dozen mocks, and the part
 * worth checking is this one.
 */
export function RewardSettings({
  terms,
  onChange,
  pending = false,
}: {
  terms: ReferralTerms;
  onChange: (payload: {
    reward_preference?: string | null;
    days_target_subscription_id?: number | null;
    set_reward_preference?: boolean;
    set_days_target?: boolean;
  }) => void;
  pending?: boolean;
}) {
  const { t } = useTranslation();
  const kindChoice = terms.allow_reward_kind_choice === true;
  const targetChoice = terms.allow_days_target_choice === true;
  if (!kindChoice && !targetChoice) return null;

  const options = terms.days_target_options ?? [];
  // Выбор двоичный: деньги ИЛИ дни. Не выбиравший получает деньги — так же, как
  // их выдаст расчёт, поэтому и отмечены они, а не «ничего не выбрано».
  const kinds = [
    {
      value: 'money',
      label: t('referral.rewardSettings.kindMoney'),
      // Сумма важнее общей фразы: без неё выбор делается вслепую — непонятно,
      // от чего отказываешься. Общая фраза остаётся, когда суммы нет.
      hint: terms.reward_choice_money || t('referral.rewardSettings.kindMoneyHint'),
      amount: Boolean(terms.reward_choice_money),
      icon: <BanknotesIcon className="h-5 w-5" />,
    },
    {
      value: 'days',
      label: t('referral.rewardSettings.kindDays'),
      hint: terms.reward_choice_days || t('referral.rewardSettings.kindDaysHint'),
      amount: Boolean(terms.reward_choice_days),
      icon: <CalendarIcon className="h-5 w-5" />,
    },
  ];
  const currentKind = terms.reward_preference === 'days' ? 'days' : 'money';

  const optionLabel = (option: ReferralDaysTargetOption) => {
    const name = option.tariff_name || t('referral.rewardSettings.subscription');
    if (!option.end_date) return name;
    const until = t('referral.rewardSettings.until', {
      date: new Date(option.end_date).toLocaleDateString(),
    });
    return `${name} — ${until}`;
  };

  const choice = (key: string, selected: boolean, label: string, onSelect: () => void) => (
    <button
      key={key}
      type="button"
      disabled={pending}
      onClick={onSelect}
      aria-pressed={selected}
      className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left text-sm transition-colors disabled:opacity-60 ${
        selected
          ? 'border-accent-500/40 bg-accent-500/10 text-dark-100'
          : 'border-dark-700/40 bg-dark-800/30 text-dark-200 hover:border-dark-600'
      }`}
    >
      <span
        aria-hidden="true"
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
          selected ? 'border-accent-400' : 'border-dark-600'
        }`}
      >
        {selected && <span className="h-2 w-2 rounded-full bg-accent-400" />}
      </span>
      <span>{label}</span>
    </button>
  );

  return (
    <div className="bento-card">
      <h2 className="text-[17px] font-bold tracking-[-0.01em] text-dark-50">
        {t('referral.rewardSettings.title')}
      </h2>
      <p className="mt-1 text-sm text-dark-400">{t('referral.rewardSettings.intro')}</p>

      {kindChoice && (
        <section className="mt-4">
          <h3 className="text-sm font-medium text-dark-200">
            {t('referral.rewardSettings.kindHeader')}
          </h3>
          <p className="mt-1 text-xs text-dark-500">{t('referral.rewardSettings.kindHint')}</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {kinds.map((kind) => {
              const selected = currentKind === kind.value;
              return (
                <button
                  key={kind.value}
                  type="button"
                  disabled={pending}
                  aria-pressed={selected}
                  onClick={() =>
                    onChange({ reward_preference: kind.value, set_reward_preference: true })
                  }
                  className={`flex items-start gap-3 rounded-xl border p-3 text-left transition-colors disabled:opacity-60 ${
                    selected
                      ? 'border-accent-500/50 bg-accent-500/10'
                      : 'border-dark-700/40 bg-dark-800/30 hover:border-dark-600'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      selected ? 'bg-accent-500/20 text-accent-300' : 'bg-dark-700/60 text-dark-400'
                    }`}
                  >
                    {kind.icon}
                  </span>
                  <span className="min-w-0">
                    <span
                      className={`block text-sm font-medium ${selected ? 'text-dark-100' : 'text-dark-200'}`}
                    >
                      {kind.label}
                    </span>
                    <span
                      className={`mt-0.5 block text-xs ${
                        kind.amount
                          ? selected
                            ? 'font-medium text-accent-300'
                            : 'font-medium text-dark-300'
                          : 'text-dark-500'
                      }`}
                    >
                      {kind.hint}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Куда класть дни спрашиваем, только когда человек выбрал дни: выбравшему
          деньги эта настройка ни на что не влияет, и раздел обещал бы влияние,
          которого нет. Если выбор вида админ не разрешил, спрашиваем всегда —
          дни тогда приходят по правилу, и цель у них есть. */}
      {targetChoice && (!kindChoice || currentKind === 'days') && (
        <section className="mt-5">
          <h3 className="text-sm font-medium text-dark-200">
            {t('referral.rewardSettings.targetHeader')}
          </h3>
          <p className="mt-1 text-xs text-dark-500">{t('referral.rewardSettings.targetHint')}</p>
          {options.length === 0 ? (
            <p className="mt-2 text-sm text-dark-400">{t('referral.rewardSettings.targetNone')}</p>
          ) : (
            <div className="mt-2 space-y-2">
              {/* Автоподбор — тоже вариант, и он обязан быть виден как выбранный:
                  иначе непонятно, что происходит сейчас. */}
              {choice(
                'auto',
                (terms.days_target_subscription_id ?? null) === null,
                t('referral.rewardSettings.targetAuto'),
                () => onChange({ days_target_subscription_id: null, set_days_target: true }),
              )}
              {options.map((option) =>
                choice(
                  String(option.id),
                  terms.days_target_subscription_id === option.id,
                  optionLabel(option),
                  () => onChange({ days_target_subscription_id: option.id, set_days_target: true }),
                ),
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export function ProgrammeTerms({ terms }: { terms: ReferralTerms }) {
  const { t } = useTranslation();
  const isTiers = terms.levels_mode === 'tiers';
  const levels = terms.levels ?? [];
  // Строки-описания остаются запасным путём: они приходят из того же источника
  // и покрывают старый сервер, который ещё не отдаёт разбор по частям.
  const fallbackLines = terms.level_descriptions ?? [];
  const progress = tierProgressText(terms, t);

  return (
    <div className="bento-card">
      <div className="mb-4">
        <h2 className="text-[17px] font-bold tracking-[-0.01em] text-dark-50">
          {t('referral.terms.title')}
        </h2>
        {/* Правило режима — одной фразой над лестницей. Без неё список
              уровней в режиме «за приглашённых» читается как складывающиеся
              награды, а в цепочке — наоборот, как выбор одной из них. */}
        <p className="mt-1 text-sm text-dark-400">
          {isTiers ? t('referral.terms.modeTiers') : t('referral.terms.modeChain')}
        </p>
      </div>

      {levels.length > 0 ? (
        <ol className="space-y-2">
          {levels.map((lvl) => (
            <li
              key={lvl.level}
              className={`rounded-xl border p-3 transition-colors ${
                lvl.is_current
                  ? 'border-accent-500/40 bg-accent-500/10'
                  : 'border-dark-700/40 bg-dark-800/30'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex h-7 min-w-7 items-center justify-center rounded-lg px-2 text-sm font-semibold ${
                    lvl.is_current ? 'bg-accent-500 text-dark-900' : 'bg-dark-700 text-dark-200'
                  }`}
                >
                  {lvl.level}
                </span>
                <span className="text-sm font-medium text-dark-100">
                  {t('referral.terms.levelLabel', { level: lvl.level })}
                </span>
                {lvl.is_current && (
                  <span className="rounded-full bg-accent-500/20 px-2 py-0.5 text-xs text-accent-300">
                    {t('referral.terms.currentBadge')}
                  </span>
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {lvl.pays_referrer ? (
                  lvl.rewards.map((reward) => (
                    <span
                      key={reward}
                      className="rounded-lg bg-success-500/15 px-2 py-1 text-sm text-success-300"
                    >
                      {reward}
                    </span>
                  ))
                ) : (
                  <span className="rounded-lg bg-dark-700/60 px-2 py-1 text-sm text-dark-400">
                    {t('referral.terms.paysNothing')}
                  </span>
                )}
                {lvl.pays_referrer && lvl.trigger_label && (
                  <span className="text-xs text-dark-400">{lvl.trigger_label}</span>
                )}
              </div>

              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-dark-400">
                {/* Условие показывается только там, где оно есть смысл: в
                      цепочке уровень открывается порогом, а в режиме за
                      приглашённых порог и определяет, какой уровень ваш. */}
                <span>
                  {lvl.required_referrals > 0
                    ? lvl.required_referrals_active_only
                      ? t('referral.terms.fromActive', { count: lvl.required_referrals })
                      : t('referral.terms.fromAny', { count: lvl.required_referrals })
                    : t('referral.terms.startingLevel')}
                </span>
                {lvl.referee_reward && (
                  <span>{t('referral.terms.refereeGets', { reward: lvl.referee_reward })}</span>
                )}
              </div>
            </li>
          ))}
        </ol>
      ) : fallbackLines.length > 0 ? (
        <ul className="space-y-2">
          {fallbackLines.map((line) => (
            <li key={line} className="flex items-start gap-2 text-sm text-dark-200">
              <span aria-hidden="true" className="mt-1 text-accent-400">
                •
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-dark-400">{t('referral.terms.noLevels')}</p>
      )}

      {terms.personal_percent != null && (
        <p className="mt-4 rounded-xl border border-warning-500/25 bg-warning-500/10 p-3 text-sm text-warning-300">
          {t('referral.terms.personalRate', { percent: terms.personal_percent })}
        </p>
      )}

      {progress && <p className="mt-4 text-sm text-dark-300">{progress}</p>}
    </div>
  );
}

export function tierProgressText(
  terms: Pick<
    ReferralTerms,
    'levels_mode' | 'tier_current_level' | 'tier_next_level' | 'tier_next_remaining'
  >,
  t: (key: string, options?: Record<string, unknown>) => string,
): string | null {
  if (terms.levels_mode !== 'tiers') return null;
  if (terms.tier_current_level == null) return t('referral.terms.tierNone');
  if (terms.tier_next_level == null) return null;
  return t('referral.terms.tierNext', {
    level: terms.tier_next_level,
    count: terms.tier_next_remaining ?? 0,
  });
}

export default function Referral() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { formatAmount, currencySymbol, formatPositive, formatWithCurrency } = useCurrency();
  const queryClient = useQueryClient();
  const [copiedLink, setCopiedLink] = useState<'cabinet' | 'bot' | null>(null);
  const [rewardChoiceError, setRewardChoiceError] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const { data: info, isLoading } = useQuery({
    queryKey: ['referral-info'],
    queryFn: referralApi.getReferralInfo,
  });

  // Build referral link for cabinet registration
  const referralLink = info?.referral_code
    ? `${window.location.origin}/login?ref=${info.referral_code}`
    : '';
  const botReferralLink = info?.bot_referral_link || '';

  const rewardChoiceMutation = useMutation({
    mutationFn: referralApi.updateRewardChoice,
    // Ответ эндпоинта — те же условия целиком, поэтому кладём их в кэш сразу:
    // повторный запрос показал бы прежний выбор на долю секунды.
    onSuccess: (updated) => queryClient.setQueryData(['referral-terms'], updated),
    onError: () => setRewardChoiceError(t('referral.rewardSettings.saveError')),
  });

  const { data: terms } = useQuery({
    queryKey: ['referral-terms'],
    queryFn: referralApi.getReferralTerms,
  });

  const { data: referralList } = useQuery({
    queryKey: ['referral-list'],
    queryFn: () => referralApi.getReferralList({ per_page: 10 }),
  });

  const { data: earnings } = useQuery({
    queryKey: ['referral-earnings'],
    queryFn: () => referralApi.getReferralEarnings({ per_page: 10 }),
  });

  const { data: branding } = useQuery({
    queryKey: ['branding'],
    queryFn: brandingApi.getBranding,
    staleTime: 60000,
  });

  // Partner status query
  const { data: partnerStatus } = useQuery({
    queryKey: ['partner-status'],
    queryFn: partnerApi.getStatus,
  });

  const isPartner = partnerStatus?.partner_status === 'approved';

  // Withdrawal is available to any referrer: the backend endpoints
  // (/cabinet/referral/withdrawal/*) do not require partner_status, so the
  // section is gated only by the admin visibility flag.
  const withdrawalVisible = terms?.partner_section_visible !== false;

  const {
    data: withdrawalBalance,
    isPending: withdrawalBalancePending,
    isError: withdrawalBalanceFailed,
  } = useQuery({
    queryKey: ['withdrawal-balance'],
    queryFn: withdrawalApi.getBalance,
    enabled: withdrawalVisible,
  });

  const { data: withdrawalHistory } = useQuery({
    queryKey: ['withdrawal-history'],
    queryFn: withdrawalApi.getHistory,
    enabled: withdrawalVisible,
  });

  /*
   * Выключенный вывод показывать нечем: сервер обнуляет всю статистику, кнопка
   * навсегда серая, а под ней стоит служебная фраза «Функция вывода
   * реферального баланса отключена». Бот в этом случае просто не рисует кнопку —
   * кабинет теперь тоже убирает весь раздел.
   *
   * Кроме одного случая: заявки, поданные до выключения, никуда не деваются и
   * остаются видны — иначе человек потеряет из виду деньги, которые ещё в
   * обработке. Пока ответ не пришёл, раздела нет вовсе: иначе «История выводов»
   * успевает мигнуть у того, кому вывод вообще не положен. Если ответ не пришёл
   * совсем, показываем как раньше — молча прятать чужие деньги хуже.
   */
  const withdrawalEnabled = withdrawalBalance?.is_withdrawal_enabled ?? withdrawalBalanceFailed;
  /* Строго «знаем, что выключен»: пока ответа нет, текст не должен дёргаться. */
  const withdrawalTurnedOff = withdrawalBalance?.is_withdrawal_enabled === false;
  const hasWithdrawalHistory = (withdrawalHistory?.items?.length ?? 0) > 0;
  const withdrawalSectionVisible =
    withdrawalVisible && !withdrawalBalancePending && (withdrawalEnabled || hasWithdrawalHistory);

  // Withdrawal cancel mutation
  const cancelWithdrawalMutation = useMutation({
    mutationFn: withdrawalApi.cancel,
    // The held amount returns to the balance.
    onSuccess: () => refreshAfterWithdrawalChange(queryClient),
  });

  const isLevelsScheme = terms?.scheme === 'levels';
  const isTiersScheme = isLevelsScheme && terms?.levels_mode === 'tiers';

  /**
   * A reward can be money, subscription days, or both. Days carry
   * amount_kopeks = 0 by design, so formatting by the money amount alone renders
   * a real "+7 days" reward as "+0.00 ₽". Zero money is omitted next to days for
   * the same reason it is on the bot side: it reports the absence of something
   * this programme never promised.
   */
  const formatEarning = useCallback(
    (earning: ReferralEarning) => {
      const days = earning.days_granted ?? 0;
      const money = earning.amount_rubles ?? 0;
      const daysLabel = days
        ? earning.tariff_name
          ? t('referral.daysWithTariff', { count: days, tariff: earning.tariff_name })
          : t('referral.days', { count: days })
        : '';

      if (days && !money) return `+${daysLabel}`;
      if (days) return `${formatPositive(money)} + ${daysLabel}`;
      return formatPositive(money);
    },
    [formatPositive, t],
  );

  const programTerms = useMemo(() => {
    if (!terms) return null;

    // Под схемой `levels` плоские поля ниже не управляют ни одним начислением:
    // выплаты идут по таблице уровней. Показывать их как «условия программы»
    // значило бы обещать пользователю то, чего бот не платит.
    if (terms.scheme === 'levels') {
      return <ProgrammeTerms terms={terms} />;
    }

    const showNewUserBonus = terms.first_topup_bonus_kopeks > 0;
    const showInviterBonus = terms.inviter_bonus_kopeks > 0;
    const cardCount = 2 + (showNewUserBonus ? 1 : 0) + (showInviterBonus ? 1 : 0);
    const gridColsMap: Record<number, string> = {
      2: 'md:grid-cols-2',
      3: 'md:grid-cols-3',
      4: 'md:grid-cols-4',
    };
    const gridCols = gridColsMap[cardCount] ?? 'md:grid-cols-4';

    return (
      <div className="bento-card">
        <h2 className="mb-4 text-[17px] font-bold tracking-[-0.01em] text-dark-50">
          {t('referral.terms.title')}
        </h2>
        <div className={`bc-stat-grid gap-4 ${gridCols}`}>
          <StatCard
            label={t('referral.terms.commission')}
            value={`${terms.commission_percent}%`}
            icon={<PercentIcon className="h-5 w-5" />}
            tone="neutral"
          />
          <StatCard
            label={t('referral.terms.minTopup')}
            value={`${formatAmount(terms.minimum_topup_rubles)}\u00A0${currencySymbol}`}
            icon={<BanknotesIcon className="h-5 w-5" />}
            tone="neutral"
          />
          {showNewUserBonus && (
            <StatCard
              label={t('referral.terms.newUserBonus')}
              value={formatPositive(terms.first_topup_bonus_rubles)}
              icon={<GiftIcon className="h-5 w-5" />}
              tone="success"
            />
          )}
          {showInviterBonus && (
            <StatCard
              label={t('referral.terms.inviterBonus')}
              value={formatPositive(terms.inviter_bonus_rubles)}
              icon={<UserPlusIcon className="h-5 w-5" />}
              tone="success"
            />
          )}
        </div>
      </div>
    );
  }, [terms, t, formatAmount, formatPositive, currencySymbol]);

  const copyLink = async (link: string, type: 'cabinet' | 'bot') => {
    if (!link) return;
    try {
      await copyToClipboard(link);
      setCopiedLink(type);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedLink(null), 2000);
    } catch {
      // clipboard write failed silently
    }
  };

  const { openTelegramLink } = usePlatform();

  // Делимся той ссылкой, что передали: из плитки — ботом (через него
  // регистрируется большинство), из карточки кабинета — кабинетом.
  const shareLink = (link: string = botReferralLink || referralLink) => {
    if (!link) return;
    // Under the levels scheme commission_percent governs nothing — payouts come
    // from the level table — so the invite must not name a rate. This text is what
    // the user forwards to a friend; a wrong number here is a promise made in their
    // name. The bot's own invite was fixed the same way.
    const botName = branding?.name || import.meta.env.VITE_APP_NAME || 'Cabinet';
    const shareText = isLevelsScheme
      ? terms?.referee_bonus_description
        ? t('referral.shareMessageBonus', { bonus: terms.referee_bonus_description, botName })
        : t('referral.shareMessagePlain', { botName })
      : t('referral.shareMessage', { percent: info?.commission_percent || 0, botName });

    if (navigator.share) {
      navigator
        .share({
          title: t('referral.title'),
          text: shareText,
          url: link,
        })
        .catch(() => {});
      return;
    }

    const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(
      link,
    )}&text=${encodeURIComponent(shareText)}`;
    openTelegramLink(telegramUrl);
  };

  if (isLoading) {
    return (
      <PageSkeleton titleWidth="w-40">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
          <div className="col-span-2 md:col-span-1">
            <StatCard loading />
          </div>
          <StatCard loading />
          <StatCard loading />
        </div>
        <Skeleton variant="card" className="h-48" />
      </PageSkeleton>
    );
  }

  // Show disabled state if referral program is disabled
  if (terms && !terms.is_enabled) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6">
        <div className="flex h-24 w-24 items-center justify-center rounded-full bg-dark-800">
          <UsersIcon className="h-12 w-12 text-dark-500" />
        </div>
        <div className="text-center">
          <h1 className="mb-2 text-xl font-bold text-dark-50">{t('referral.title')}</h1>
          <p className="text-dark-400">{t('referral.disabled')}</p>
        </div>
      </div>
    );
  }

  const partnerStatusValue = partnerStatus?.partner_status ?? 'none';
  const showApplySection = partnerStatusValue === 'none';
  const showPendingSection = partnerStatusValue === 'pending';
  const showApprovedSection = partnerStatusValue === 'approved';
  const showRejectedSection = partnerStatusValue === 'rejected';

  const totalReferrals = info?.total_referrals || 0;
  const activeReferrals = info?.active_referrals || 0;
  const hasReferrals = totalReferrals > 0;
  const commissionPercent = info?.commission_percent || 0;
  // Основная ссылка для кнопки «Скопировать» в плитке — бот: через него
  // регистрируется большинство; без бота — ссылка на кабинет.
  const primaryLink = botReferralLink || referralLink;
  const primaryLinkType: 'bot' | 'cabinet' = botReferralLink ? 'bot' : 'cabinet';
  const partnerVisible = terms?.partner_section_visible !== false;

  const heroBig = hasReferrals
    ? formatPositive(info?.total_earnings_rubles || 0)
    : isLevelsScheme
      ? terms?.referee_bonus_description ||
        t('referral.stats.levelsValue', { count: terms?.max_level_depth || 1 })
      : `${commissionPercent}%`;
  const heroSub = hasReferrals
    ? [
        t('referral.hero.active', { count: activeReferrals }),
        info?.total_earnings_days
          ? t('referral.stats.earnedDays', { count: info.total_earnings_days })
          : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : isLevelsScheme
      ? t('referral.shareHintLevels')
      : t('referral.hero.emptySub', { percent: commissionPercent });

  return (
    <div className="space-y-4">
      <PageHeader title={t('referral.title')} />

      {/* Плитка статуса — как на главной. Пока никого нет, крупно то, ради чего
          приглашать (процент); когда есть — сколько уже заработано. */}
      <HeroCard
        tone={hasReferrals ? 'success' : 'accent'}
        label={t('referral.title')}
        status={
          hasReferrals
            ? t('referral.hero.invited', { count: totalReferrals })
            : t('referral.hero.noneYet')
        }
        meta={isPartner ? t('referral.partner.partnerStatus') : undefined}
        big={heroBig}
        sub={heroSub}
      >
        <HeroActions>
          <ActionButton
            tone={hasReferrals ? 'success' : 'accent'}
            onClick={() => shareLink(primaryLink)}
            disabled={!primaryLink}
          >
            <ShareIcon />
            {t('referral.shareButton')}
          </ActionButton>
          <ActionButton
            kind="secondary"
            tone={hasReferrals ? 'success' : 'accent'}
            onClick={() => copyLink(primaryLink, primaryLinkType)}
            disabled={!primaryLink}
          >
            {copiedLink === primaryLinkType ? <CheckIcon /> : <CopyIcon />}
            {copiedLink === primaryLinkType ? t('referral.copied') : t('referral.copyLink')}
          </ActionButton>
        </HeroActions>
      </HeroCard>

      {hasReferrals && (
        <div className="bc-stat-grid gap-3 lg:grid-cols-3 lg:gap-4">
          <StatTile
            icon={<UsersIcon />}
            label={t('referral.stats.totalReferrals')}
            value={totalReferrals}
            note={`${activeReferrals} ${t('referral.stats.activeReferrals').toLowerCase()}`}
          />
          <StatTile
            icon={<PercentIcon />}
            iconTone="accent"
            label={
              // В режиме «за приглашённых» глубины сети не существует — цепочка не
              // обходится вовсе. Показывать её там значит обещать выплаты за
              // приглашённых чужими приглашёнными, которых в этом режиме не бывает.
              isTiersScheme
                ? t('referral.stats.yourLevel')
                : isLevelsScheme
                  ? t('referral.stats.chainDepth')
                  : t('referral.stats.commissionRate')
            }
            value={
              isTiersScheme
                ? (terms?.tier_current_level ?? null) === null
                  ? t('referral.stats.levelNotReached')
                  : String(terms?.tier_current_level)
                : isLevelsScheme
                  ? t('referral.stats.levelsValue', { count: terms?.max_level_depth || 1 })
                  : `${commissionPercent}%`
            }
          />
          <div className="col-span-2 lg:col-span-1">
            <StatTile
              icon={<BanknotesIcon />}
              iconTone="success"
              label={t('referral.stats.totalEarnings')}
              value={formatPositive(info?.total_earnings_rubles || 0)}
              valueClassName="text-success-400"
              note={
                info?.total_earnings_days
                  ? t('referral.stats.earnedDays', { count: info.total_earnings_days })
                  : undefined
              }
            />
          </div>
        </div>
      )}

      {/* Две ссылки — как в боте: на бота и на кабинет, у каждой свой QR,
          чтобы показать с экрана и не пересылать. */}
      <Section
        title={t('referral.yourLink')}
        hint={
          isLevelsScheme
            ? t('referral.shareHintLevels')
            : t('referral.shareHint', { percent: commissionPercent })
        }
      >
        <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
          {botReferralLink && (
            <ReferralLinkCard
              icon={<TelegramIcon />}
              label={t('referral.botLink')}
              link={botReferralLink}
              copied={copiedLink === 'bot'}
              onCopy={() => copyLink(botReferralLink, 'bot')}
              onShare={() => shareLink(botReferralLink)}
            />
          )}
          <ReferralLinkCard
            icon={<LinkIcon />}
            label={t('referral.cabinetLink')}
            link={referralLink}
            copied={copiedLink === 'cabinet'}
            onCopy={() => copyLink(referralLink, 'cabinet')}
            onShare={() => shareLink(referralLink)}
          />
        </div>
      </Section>

      {/* Program Terms */}
      {programTerms}

      {/* Reward Settings */}
      {terms && (
        <div>
          <RewardSettings
            terms={terms}
            pending={rewardChoiceMutation.isPending}
            onChange={(payload) => {
              setRewardChoiceError(null);
              rewardChoiceMutation.mutate(payload);
            }}
          />
          {/* Ошибка сохранения обязана быть видна: без неё нажатие выглядит
              принятым, а выбор остаётся прежним. */}
          {rewardChoiceError && (
            <p
              role="alert"
              className="mt-2 rounded-xl border border-error-500/30 bg-error-500/10 p-3 text-sm text-error-400"
            >
              {rewardChoiceError}
            </p>
          )}
        </div>
      )}

      {/* Referrals List */}
      <Section title={t('referral.yourReferrals')}>
        {referralList?.items && referralList.items.length > 0 ? (
          referralList.items.map((ref) => (
            <ListRow
              key={ref.id}
              icon={<UsersIcon />}
              iconTone={ref.has_paid ? 'success' : undefined}
              title={ref.first_name || ref.username || t('referral.anonymousUser', { id: ref.id })}
              subtitle={new Date(ref.created_at).toLocaleDateString(i18n.language)}
              trailing={
                ref.has_paid ? (
                  <span className="badge-success">{t('referral.status.paid')}</span>
                ) : (
                  <span className="badge-neutral">{t('referral.status.pending')}</span>
                )
              }
            />
          ))
        ) : (
          <EmptyState icon={<UserPlusIcon />}>{t('referral.noReferrals')}</EmptyState>
        )}
      </Section>

      {/* Earnings History */}
      {earnings?.items && earnings.items.length > 0 && (
        <Section title={t('referral.earningsHistory')}>
          {earnings.items.map((earning) => (
            <ListRow
              key={earning.id}
              icon={<ArrowDownIcon />}
              iconTone="success"
              title={
                earning.referral_first_name ||
                earning.referral_username ||
                t('referral.anonymousReferral')
              }
              subtitle={
                <>
                  {t(`referral.reasons.${earning.reason}`, earning.reason)}
                  {(earning.level ?? 1) > 1 &&
                    ` • ${t('referral.levelBadge', { count: earning.level ?? 1 })}`}{' '}
                  • {new Date(earning.created_at).toLocaleDateString(i18n.language)}
                </>
              }
              // Начисление бывает длинным («+1 234,56 ₽ + 90 дн. «Тариф»»): оно
              // занимает не больше половины строки и переносится.
              trailing={
                <span className="block max-w-[45vw] text-[15px] font-bold text-success-400 [overflow-wrap:anywhere] sm:max-w-[260px]">
                  {formatEarning(earning)}
                </span>
              }
            />
          ))}
        </Section>
      )}

      {/* ==================== Partner Application Section ==================== */}

      {/* Status: none — Become a Partner CTA */}
      {partnerVisible && showApplySection && (
        <Section>
          {/* На компьютере кнопка в одной строке с текстом, справа; на телефоне — под ним. */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <IconChip tone="accent" size="lg">
                <PartnerIcon />
              </IconChip>
              <div className="min-w-0 flex-1">
                <h2 className="text-[17px] font-bold tracking-[-0.01em] text-dark-50">
                  {t('referral.partner.becomePartner')}
                </h2>
                <p className="mt-1 text-[15px] leading-snug text-dark-300">
                  {/* Обещать вывод заработка, когда вывод выключен, нельзя: заявку
                    подадут ради того, чего не будет. */}
                  {t(
                    withdrawalTurnedOff
                      ? 'referral.partner.becomePartnerDescNoWithdrawal'
                      : 'referral.partner.becomePartnerDesc',
                  )}
                </p>
              </div>
            </div>
            <div className="flex sm:shrink-0">
              <ActionButton
                className="sm:min-w-[200px] sm:flex-none sm:px-7"
                onClick={() => navigate('/referral/partner/apply')}
              >
                {t('referral.partner.applyButton')}
              </ActionButton>
            </div>
          </div>
        </Section>
      )}

      {/* Status: pending — Application Under Review */}
      {partnerVisible && showPendingSection && (
        <Section tone="warning">
          <div className="flex items-start gap-3">
            <IconChip tone="warning" size="lg">
              <ClockIcon />
            </IconChip>
            <div className="min-w-0 flex-1">
              <h2 className="text-[17px] font-bold tracking-[-0.01em] text-dark-50">
                {t('referral.partner.underReview')}
              </h2>
              <p className="mt-1 text-[15px] leading-snug text-dark-300">
                {t('referral.partner.underReviewDesc')}
              </p>
              {partnerStatus?.latest_application?.created_at && (
                <p className="mt-2 text-[13px] text-dark-400">
                  {t('referral.partner.submittedAt', {
                    date: new Date(partnerStatus.latest_application.created_at).toLocaleDateString(
                      i18n.language,
                    ),
                  })}
                </p>
              )}
            </div>
          </div>
        </Section>
      )}

      {/* Status: approved — Partner Badge */}
      {partnerVisible && showApprovedSection && (
        <Section tone="success">
          <div className="flex items-start gap-3">
            <IconChip tone="success" size="lg">
              <PartnerIcon />
            </IconChip>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[17px] font-bold tracking-[-0.01em] text-dark-50">
                  {t('referral.partner.partnerStatus')}
                </h2>
                <span className="badge-success">{t('referral.partner.active')}</span>
              </div>
              <p className="mt-1 text-[15px] leading-snug text-dark-300">
                {t('referral.partner.commissionInfo', {
                  percent: partnerStatus?.commission_percent ?? 0,
                })}
              </p>
            </div>
          </div>
          {withdrawalSectionVisible && (
            <div className="mt-4 flex">
              <a
                href="#withdrawal-section"
                className={buttonClass('secondary', 'success', 'sm:flex-none')}
              >
                {t('referral.withdrawal.goToWithdrawal')}
              </a>
            </div>
          )}
        </Section>
      )}

      {/* Status: rejected — Rejection Notice */}
      {partnerVisible && showRejectedSection && (
        <Section tone="error">
          <div className="flex items-start gap-3">
            <IconChip tone="error" size="lg">
              <ExclamationIcon />
            </IconChip>
            {/* Ссылка в комментарии администратора распирала колонку — обрезался заголовок. */}
            <div className="min-w-0 flex-1">
              <h2 className="text-[17px] font-bold tracking-[-0.01em] text-dark-50">
                {t('referral.partner.rejected')}
              </h2>
              {partnerStatus?.latest_application?.admin_comment && (
                <p className="mt-1 text-[15px] leading-snug text-dark-300 [overflow-wrap:anywhere]">
                  {partnerStatus.latest_application.admin_comment}
                </p>
              )}
            </div>
          </div>
          <div className="mt-4 flex">
            <ActionButton
              className="sm:flex-none"
              onClick={() => navigate('/referral/partner/apply')}
            >
              {t('referral.partner.reapplyButton')}
            </ActionButton>
          </div>
        </Section>
      )}

      {/* ==================== Partner Campaigns Section ==================== */}

      {partnerVisible &&
        isPartner &&
        partnerStatus?.campaigns &&
        partnerStatus.campaigns.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-3 px-1">
              <IconChip tone="accent">
                <LinkIcon />
              </IconChip>
              <h2 className="text-[17px] font-bold tracking-[-0.01em] text-dark-50">
                {t('referral.partner.yourCampaigns')}
              </h2>
            </div>

            {partnerStatus.campaigns.map((campaign) => (
              <CampaignCard key={campaign.id} campaign={campaign} />
            ))}
          </div>
        )}

      {/* ==================== Withdrawal Section ==================== */}

      {withdrawalSectionVisible && (
        <div id="withdrawal-section" className="scroll-mt-24 space-y-4">
          {/* Withdrawal Balance Card */}
          {withdrawalEnabled && withdrawalBalance && (
            <Section title={t('referral.withdrawal.title')}>
              <div className="text-[13px] font-medium text-dark-400">
                {t('referral.withdrawal.available')}
              </div>
              <div className="mt-1 text-[32px] font-extrabold leading-none tracking-[-0.03em] text-success-400 tabular-nums">
                {formatWithCurrency(withdrawalBalance.available_total / 100)}
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[13px] sm:grid-cols-4">
                {(
                  [
                    ['referral.withdrawal.totalEarned', withdrawalBalance.total_earned, ''],
                    ['referral.withdrawal.withdrawn', withdrawalBalance.withdrawn, ''],
                    ['referral.withdrawal.spent', withdrawalBalance.referral_spent, ''],
                    [
                      'referral.withdrawal.pending',
                      withdrawalBalance.pending,
                      withdrawalBalance.pending > 0 ? 'text-warning-400' : '',
                    ],
                  ] as const
                ).map(([key, kopeks, cls]) => (
                  <div key={key}>
                    <dt className="text-dark-400">{t(key)}</dt>
                    <dd className={`mt-0.5 text-[15px] font-bold tabular-nums text-dark-50 ${cls}`}>
                      {formatWithCurrency(kopeks / 100)}
                    </dd>
                  </div>
                ))}
              </dl>

              {((withdrawalBalance.pending_held ?? 0) > 0 ||
                (withdrawalBalance.maturing_kopeks ?? 0) > 0) && (
                <div className="mt-3 space-y-1 text-sm text-dark-400">
                  {(withdrawalBalance.pending_held ?? 0) > 0 && (
                    <p>
                      {t('referral.withdrawal.pendingHeld', {
                        amount: formatWithCurrency((withdrawalBalance.pending_held ?? 0) / 100),
                      })}
                    </p>
                  )}
                  {(withdrawalBalance.maturing_kopeks ?? 0) > 0 && (
                    <p>
                      {t('referral.withdrawal.maturing', {
                        amount: formatWithCurrency((withdrawalBalance.maturing_kopeks ?? 0) / 100),
                        days: withdrawalBalance.earning_hold_days ?? 0,
                      })}
                    </p>
                  )}
                </div>
              )}

              <div className="mt-5 flex">
                <ActionButton
                  tone="success"
                  className="sm:flex-none"
                  onClick={() => navigate('/referral/withdrawal/request')}
                  disabled={!withdrawalBalance.can_request}
                >
                  <WalletIcon />
                  {t('referral.withdrawal.requestButton')}
                </ActionButton>
              </div>
              {!withdrawalBalance.can_request && withdrawalBalance.cannot_request_reason ? (
                <p className="mt-2 text-[13px] text-dark-400">
                  {withdrawalBalance.cannot_request_reason}
                </p>
              ) : (
                withdrawalBalance.min_amount_kopeks > 0 && (
                  <p className="mt-2 text-[13px] text-dark-400">
                    {t('referral.withdrawal.minAmount', {
                      amount: formatWithCurrency(withdrawalBalance.min_amount_kopeks / 100),
                    })}
                  </p>
                )
              )}
            </Section>
          )}

          {/* Withdrawal History */}
          <Section title={t('referral.withdrawal.history')}>
            {cancelWithdrawalMutation.isError && (
              <p role="alert" className="mb-3 text-sm text-error-400">
                {getLocalizedApiErrorMessage(
                  cancelWithdrawalMutation.error,
                  t('referral.withdrawal.cancelError'),
                  t,
                )}
              </p>
            )}
            {withdrawalHistory?.items && withdrawalHistory.items.length > 0 ? (
              withdrawalHistory.items.map((item) => (
                <ListRow
                  key={item.id}
                  icon={<ArrowUpIcon />}
                  title={
                    // Сумма и статус не рвутся внутри себя: не влезли рядом —
                    // статус уходит строкой ниже, а не «₽» и полбейджа.
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="whitespace-nowrap tabular-nums">
                        {formatWithCurrency(item.amount_rubles)}
                      </span>
                      <span
                        className={`whitespace-nowrap ${getWithdrawalStatusBadge(item.status)}`}
                      >
                        {t(`referral.withdrawal.status.${item.status}`, item.status)}
                      </span>
                      {item.status === 'pending' && item.is_amount_held && (
                        <span className="whitespace-nowrap text-xs font-normal text-dark-400">
                          {t('referral.withdrawal.amountHeld')}
                        </span>
                      )}
                      {(item.status === 'rejected' || item.status === 'cancelled') &&
                        item.is_hold_released && (
                          <span className="whitespace-nowrap text-xs font-normal text-dark-400">
                            {t('referral.withdrawal.holdReleased')}
                          </span>
                        )}
                    </span>
                  }
                  subtitle={
                    <>
                      {new Date(item.created_at).toLocaleDateString(i18n.language)}
                      {item.payment_details && (
                        <span className="ml-1">
                          &bull;{' '}
                          {item.payment_details.length > 40
                            ? `${item.payment_details.slice(0, 40)}...`
                            : item.payment_details}
                        </span>
                      )}
                      {item.admin_comment && (
                        <span className="mt-1 block text-dark-300">{item.admin_comment}</span>
                      )}
                    </>
                  }
                  trailing={
                    item.status === 'pending' ? (
                      <button
                        type="button"
                        onClick={() => cancelWithdrawalMutation.mutate(item.id)}
                        disabled={cancelWithdrawalMutation.isPending}
                        className="min-h-10 rounded-xl px-3 text-[13px] font-semibold text-error-400 transition-colors hover:bg-error-500/10 disabled:opacity-50"
                      >
                        {t('common.cancel')}
                      </button>
                    ) : undefined
                  }
                />
              ))
            ) : (
              <EmptyState icon={<WalletIcon />}>{t('referral.withdrawal.noHistory')}</EmptyState>
            )}
          </Section>
        </div>
      )}
    </div>
  );
}

/**
 * Ссылка с QR-кодом: QR на белом — так его читает любая камера, в том числе
 * в тёмной теме. Нажатие на QR увеличивает его, чтобы показать с экрана.
 */
function ReferralLinkCard({
  icon,
  label,
  link,
  copied,
  onCopy,
  onShare,
}: {
  icon: ReactNode;
  label: string;
  link: string;
  copied: boolean;
  onCopy: () => void;
  onShare?: () => void;
}) {
  const { t } = useTranslation();
  const [big, setBig] = useState(false);
  return (
    // Без своей рамки и фона: карточка в карточке читается как шум. Ссылки
    // разделены линией, в две колонки на широком экране — без неё.
    <div className="border-t border-dark-700/40 pt-4 first:border-t-0 first:pt-0 lg:border-t-0 lg:pt-0">
      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => setBig((v) => !v)}
          disabled={!link}
          aria-label={t('referral.qr.toggle', { label })}
          aria-expanded={big}
          className={`shrink-0 rounded-2xl bg-white p-2 transition-[width,height] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/60 ${
            big ? 'h-[188px] w-[188px]' : 'h-[104px] w-[104px]'
          }`}
        >
          {link && <QRCodeSVG value={link} size={big ? 172 : 88} level="M" includeMargin={false} />}
        </button>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2 text-sm font-semibold text-dark-100 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:text-accent-400">
            {icon}
            {label}
          </div>
          <div
            className="mt-1 line-clamp-2 break-all font-mono text-[12px] leading-snug text-dark-400"
            title={link}
          >
            {link}
          </div>
          {/* Один ряд без переноса: «Копировать» берёт остаток ширины,
              «Поделиться» — квадрат справа, не уезжает под неё. */}
          <div className="mt-auto flex gap-2 pt-2">
            <ActionButton
              kind={copied ? 'secondary' : 'neutral'}
              tone="success"
              className="min-h-10 min-w-0 flex-1 gap-1.5 rounded-full px-3 text-[13px]"
              onClick={onCopy}
              disabled={!link}
            >
              {copied ? <CheckIcon /> : <CopyIcon />}
              {copied ? t('referral.copied') : t('referral.copyLink')}
            </ActionButton>
            {onShare && (
              <button
                type="button"
                onClick={onShare}
                disabled={!link}
                aria-label={t('referral.shareButton')}
                title={t('referral.shareButton')}
                className={buttonClass(
                  'neutral',
                  'accent',
                  'min-h-10 w-10 shrink-0 grow-0 rounded-full px-0',
                )}
              >
                <ShareIcon className="h-[18px] w-[18px]" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
