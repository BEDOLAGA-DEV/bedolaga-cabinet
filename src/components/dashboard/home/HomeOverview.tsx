import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';

import {
  CalendarIcon,
  CardIcon,
  ChevronRightIcon,
  DevicesIcon,
  GiftIcon,
  PlusIcon,
  ShuffleIcon,
  TagIcon,
  TrafficIcon,
  UsersIcon,
} from '@/components/icons';
import { CountUpText } from './CountUpText';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useCurrency } from '@/hooks/useCurrency';
import { useHaptic } from '@/platform';
import type { Subscription, TrialInfo } from '@/types';
import i18n from '@/i18n';
import { formatTraffic } from '@/utils/formatTraffic';
import { uiLocale } from '@/utils/uiLocale';
import { BUTTON_BASE, NEUTRAL_BUTTON, TONE } from '@/components/page/tone';
import { DayDots, litDots, type DayDotsVariant } from '@/components/brand/DayDots';
import {
  connectPath,
  homeState,
  subscriptionPagePath,
  tariffPath,
  type HomeAction,
  type HomeKind,
} from './homeState';

/** Значки кнопок плитки статуса — те же, что у этих действий на странице подписки. */
const ACTION_ICON: Record<HomeAction['label'], ReactNode> = {
  connect: <DevicesIcon />,
  renew: <CalendarIcon />,
  switchTariff: <ShuffleIcon />,
  autopay: <CardIcon />,
  buyTariff: <TagIcon />,
  plans: <TagIcon />,
  tryFree: <GiftIcon />,
};

export interface HomeOverviewProps {
  loading: boolean;
  subscription: Subscription | null;
  devicesTotal: number;
  /** Свежий трафик после refresh; иначе берём из подписки. */
  traffic?: { used_gb: number; percent: number; unlimited: boolean } | null;
  balanceRubles: number;
  referral: { enabled: boolean; count: number; earningsRubles: number };
  /** Бесплатный пробный период, который можно включить прямо с главной. */
  freeTrial: TrialInfo | null;
  onActivateTrial: () => void;
  trialPending: boolean;
  trialError: string | null;
  /** Промо-предложения: под плиткой статуса, над плитками — на телефоне иначе их не видно. */
  promo?: ReactNode;
}

/**
 * Кнопки плитки статуса: «Подключить» и «Попробовать» — белая основная, как на
 * сайте; продление и тарифы — оранжевая (акцент). Вторая — светлое стекло.
 */
const WHITE_BUTTON = 'bc-btn-main';
const isWhiteAction = (a: HomeAction) => a.label === 'connect' || a.label === 'tryFree';

/** Точки-дни по состоянию: трафик кончился — приглушённо, срок кончился — погасли. */
const DOTS_VARIANT: Record<HomeKind, DayDotsVariant> = {
  none: 'live',
  trial: 'live',
  active: 'live',
  expiring: 'live',
  limited: 'dim',
  expired: 'off',
};

/** «23 дня» → число крупно, слово мельче. Без числа в строке — как есть. */
function splitCount(text: string, value: number | null): [string, string, string] | null {
  if (value === null) return null;
  const digits = String(value);
  const at = text.indexOf(digits);
  if (at < 0) return null;
  return [text.slice(0, at), digits, text.slice(at + digits.length)];
}

/** «2 из 3», «240 ₽» → первое число крупно, остальное мельче. */
function splitLead(text: string): [string, string] {
  const m = /^([+\-−]?[\d\s\u00a0.,]*\d)(.*)$/su.exec(text);
  return m ? [m[1], m[2]] : [text, ''];
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(uiLocale(), {
    day: 'numeric',
    month: 'long',
    year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  });
}

/**
 * Трафик для плитки: «41 ГБ», а не «41,0 ГБ» — в узкой плитке телефона дробная
 * часть съедает строку. Меньше 10 ГБ десятые ещё значимы; терабайты — как везде.
 */
function compactTraffic(gb: number): string {
  if (gb >= 1000 || gb < 1) return formatTraffic(gb);
  const n = new Intl.NumberFormat(uiLocale(), { maximumFractionDigits: gb < 10 ? 1 : 0 }).format(
    gb,
  );
  return `${n} ${i18n.t('common.units.gb', 'GB')}`;
}

export function HomeOverview(props: HomeOverviewProps) {
  const { t } = useTranslation();
  const haptic = useHaptic();
  const { formatAmount, currencySymbol } = useCurrency();
  const { subscription: sub, devicesTotal, referral } = props;

  if (props.loading) return <HomeSkeleton />;

  const deviceLimit = sub?.device_limit ?? 0;
  const atDeviceLimit = deviceLimit > 0 && devicesTotal >= deviceLimit;
  const state = homeState(sub, { trialAvailable: !!props.freeTrial, atDeviceLimit });
  const tone = TONE[state.tone];
  // Целые рубли — без «,00»: «240 ₽», а не «240,00 ₽».
  const money = (rub: number) =>
    `${formatAmount(rub, Number.isInteger(rub) ? 0 : 2)} ${currencySymbol}`;

  const statusText = t(`home.status.${state.kind}`);
  const tariffName = sub && !sub.is_trial ? sub.tariff_name : null;

  let big: string;
  /** Число внутри big для подсчёта; null — в строке числа нет. */
  let bigCount: number | null = null;
  let sub1: string;
  /** Подписи справа от числа дней: «до 24 декабря», «автоплатёж включён». */
  let sideParts: string[] | null = null;
  if (!sub) {
    bigCount = props.freeTrial ? props.freeTrial.duration_days : null;
    big = props.freeTrial
      ? t('home.big.trialDays', { count: props.freeTrial.duration_days })
      : t('home.big.noSub');
    sub1 = props.freeTrial ? t('home.sub.trialOffer') : t('home.sub.noSub');
  } else if (state.kind === 'expired') {
    big = t('home.big.paused');
    sub1 = [
      t('home.sub.endedOn', { date: formatDate(sub.end_date) }),
      devicesTotal > 0 ? t('home.sub.devicesKept', { count: devicesTotal }) : '',
    ]
      .filter(Boolean)
      .join(' ');
  } else if (state.kind === 'limited') {
    big = t('home.big.trafficOut');
    sub1 = t('home.sub.limited', { date: formatDate(sub.end_date) });
  } else {
    bigCount = sub.days_left >= 1 ? sub.days_left : Math.max(1, sub.hours_left);
    big =
      sub.days_left >= 1
        ? t('home.big.days', { count: sub.days_left })
        : t('home.big.hours', { count: Math.max(1, sub.hours_left) });
    sideParts = [
      t('home.sub.until', { date: formatDate(sub.end_date) }),
      !sub.is_trial && sub.autopay_enabled ? t('home.sub.autopayOn') : '',
    ].filter(Boolean);
    sub1 = sideParts.join(' · ');
  }

  const renderAction = (a: HomeAction, kind: 'primary' | 'secondary') => {
    // Главное действие всегда крупнее второго. На телефоне две подписи в ряд не
    // влезают — главная во всю ширину, вторая под ней ниже и мельче. Шире —
    // в один ряд, главной достаётся втрое больше свободного места.
    const cls = `${BUTTON_BASE} !rounded-full ${
      kind === 'primary'
        ? `${isWhiteAction(a) ? WHITE_BUTTON : TONE.accent.primary} basis-full sm:basis-auto sm:grow-[3] lg:grow-0 lg:min-w-[220px]`
        : `${NEUTRAL_BUTTON} max-sm:!min-h-11 max-sm:!text-[14px] lg:grow-0`
    }`;
    const label =
      a.action === 'activateTrial' && props.trialPending
        ? t('home.action.activating')
        : t(`home.action.${a.label}`);
    if (a.action === 'activateTrial') {
      return (
        <button
          key={a.label}
          type="button"
          className={cls}
          disabled={props.trialPending}
          aria-busy={props.trialPending}
          onClick={() => {
            haptic.impact('medium');
            props.onActivateTrial();
          }}
        >
          {ACTION_ICON[a.label]}
          {label}
        </button>
      );
    }
    return (
      <Link
        key={a.label}
        to={a.to ?? '/'}
        className={cls}
        onClick={() => haptic.impact(kind === 'primary' ? 'medium' : 'light')}
      >
        {/* Значки те же, что у этих кнопок на странице подписки. */}
        {ACTION_ICON[a.label]}
        {label}
      </Link>
    );
  };

  // Плитки по состоянию: у новичка и закончившейся подписки нечего мерить.
  const showUsage = !!sub && state.kind !== 'expired';
  const unlimitedDevices = deviceLimit === 0;
  const trafficUnlimited = props.traffic?.unlimited ?? (sub ? sub.traffic_limit_gb === 0 : false);
  const trafficUsed = props.traffic?.used_gb ?? sub?.traffic_used_gb ?? 0;
  const trafficPercent = Math.min(
    100,
    Math.max(0, props.traffic?.percent ?? sub?.traffic_used_percent ?? 0),
  );
  const trafficHot = !trafficUnlimited && (trafficPercent >= 80 || state.kind === 'limited');

  const bigParts = splitCount(big, bigCount);

  let stagger = 0;
  const next = () => ({ '--stagger': stagger++ }) as CSSProperties;

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      <section
        aria-label={statusText}
        data-kind={state.kind}
        data-tone={state.tone}
        className={`bento-card bc-hero col-span-2 border lg:col-span-4 ${state.tone === 'accent' ? '' : state.tone === 'warning' ? '!border-warning-500/25' : '!border-error-500/25'}`}
        style={next()}
      >
        <div className="flex items-center justify-between gap-3 text-sm font-semibold">
          <span className="flex min-w-0 items-center gap-2">
            <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${tone.dot}`} />
            <span className={`truncate ${tone.label}`}>{statusText}</span>
          </span>
          {tariffName && (
            <span className="min-w-0 truncate font-medium text-dark-300">{tariffName}</span>
          )}
        </div>

        <DayDots
          className="mt-5"
          variant={DOTS_VARIANT[state.kind]}
          lit={
            sub
              ? litDots(sub.days_left, sub.hours_left)
              : props.freeTrial
                ? litDots(props.freeTrial.duration_days)
                : 0
          }
        />

        <div className="mt-5 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-8">
          <div className="flex min-w-0 flex-1 flex-wrap items-end justify-between gap-x-4 gap-y-2">
            {bigParts ? (
              <div className="min-w-0 leading-none text-dark-50">
                {bigParts[0]}
                <span className="text-[52px] font-bold tracking-[-0.045em] tabular-nums sm:text-6xl">
                  <CountUpText text={bigParts[1]} value={bigCount ?? 0} />
                </span>
                <span className="ml-1.5 inline-block text-[17px] font-medium leading-tight text-dark-300">
                  {bigParts[2].trim()}
                </span>
                {!sideParts && (
                  <p className="mt-3 max-w-[52ch] text-[15px] leading-snug text-dark-300">{sub1}</p>
                )}
              </div>
            ) : (
              <div className="min-w-0">
                <div className="break-words text-[30px] font-bold leading-tight tracking-[-0.035em] text-dark-50 sm:text-4xl">
                  {big}
                </div>
                <p className="mt-2 max-w-[52ch] text-[15px] leading-snug text-dark-300">{sub1}</p>
              </div>
            )}
            {bigParts && sideParts && (
              <p className="ml-auto shrink-0 pb-1 text-right text-[13px] leading-snug text-dark-300">
                {sideParts.map((part) => (
                  <span key={part} className="block">
                    {part}
                  </span>
                ))}
              </p>
            )}
          </div>
          <div
            className="flex flex-wrap gap-2 lg:flex-nowrap lg:justify-end"
            data-onboarding={sub ? 'connect-devices' : undefined}
          >
            {renderAction(state.primary, 'primary')}
            {state.secondary && renderAction(state.secondary, 'secondary')}
          </div>
        </div>
        {props.trialError && (
          <p role="alert" className="mt-3 text-sm text-error-400">
            {props.trialError}
          </p>
        )}
      </section>

      {props.promo && <div className="col-span-2 empty:hidden lg:col-span-4">{props.promo}</div>}

      {showUsage && sub && (
        <div className="relative min-w-0" style={next()}>
          <Tile
            to={subscriptionPagePath(sub.id, 'devices')}
            label={t('home.tile.devices')}
            icon={<DevicesIcon />}
            reserveTopRight={!atDeviceLimit && Boolean(sub.subscription_url)}
            value={
              unlimitedDevices
                ? String(devicesTotal)
                : t('home.tile.devicesOf', { used: devicesTotal, limit: deviceLimit })
            }
            note={unlimitedDevices ? t('home.tile.devicesUnlimited') : undefined}
          >
            {!unlimitedDevices && deviceLimit <= 10 && (
              <span className="mt-auto flex gap-1.5 pt-3" aria-hidden="true">
                {Array.from({ length: deviceLimit }, (_, i) => (
                  <span
                    key={i}
                    className={`h-1 flex-1 rounded-full ${i < devicesTotal ? 'bg-accent-500' : 'bg-white/[0.12]'}`}
                  />
                ))}
              </span>
            )}
          </Tile>
          {!atDeviceLimit && sub.subscription_url && (
            <Link
              to={connectPath(sub.id)}
              aria-label={t('home.tile.addDevice')}
              title={t('home.tile.addDevice')}
              onClick={() => haptic.impact('light')}
              className="absolute right-[calc(var(--bento-padding)-6px)] top-[calc(var(--bento-padding)-7px)] flex h-[32px] w-[32px] items-center justify-center rounded-full bg-accent-500/15 text-accent-400 transition-colors hover:bg-accent-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/60"
            >
              <PlusIcon className="h-[18px] w-[18px]" />
            </Link>
          )}
        </div>
      )}

      {showUsage && sub && (
        <div className="min-w-0" style={next()}>
          <Tile
            to={tariffPath(sub)}
            label={t('home.tile.traffic')}
            icon={<TrafficIcon />}
            value={compactTraffic(trafficUsed)}
            note={
              trafficUnlimited
                ? t('home.tile.trafficUnlimited')
                : t('home.tile.trafficLimit', { limit: compactTraffic(sub.traffic_limit_gb) })
            }
            hot={trafficHot}
            className="bc-tile-vi"
          >
            {!trafficUnlimited && (
              <span
                className="mt-auto block h-1 overflow-hidden rounded-full bg-white/[0.12]"
                aria-hidden="true"
              >
                <span
                  className={`block h-full rounded-full transition-[width] duration-700 ease-out ${trafficHot ? TONE.warning.bar : 'bg-[var(--bc-vi-2)]'}`}
                  style={{ width: `${trafficPercent}%` }}
                />
              </span>
            )}
          </Tile>
        </div>
      )}

      {!sub && (
        <div className="bento-card col-span-2" style={next()}>
          <h3 className="text-[15px] font-semibold text-dark-50">{t('home.steps.title')}</h3>
          <ol className="bc-steps-grid mt-4 gap-3">
            {[
              props.freeTrial ? 'home.steps.trial' : 'home.steps.plan',
              'home.steps.app',
              'home.steps.connect',
            ].map((key, i) => (
              <li key={key} className="flex min-w-0 flex-col gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-500/15 text-[13px] font-bold text-accent-400">
                  {i + 1}
                </span>
                <span className="break-words text-[13px] leading-snug text-dark-300">{t(key)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className={`min-w-0 ${referral.enabled ? '' : 'col-span-2'}`} style={next()}>
        <Tile
          to="/balance"
          label={t('home.tile.balance')}
          icon={<CardIcon />}
          value={money(props.balanceRubles)}
          link={t('home.tile.topUp')}
        />
      </div>

      {referral.enabled && (
        <div className="min-w-0" style={next()}>
          <Tile
            to="/referral"
            label={t('home.tile.friends')}
            icon={<UsersIcon />}
            value={String(referral.count)}
            note={t('home.tile.earned', { amount: money(referral.earningsRubles) })}
            link={t('home.tile.invite')}
          />
        </div>
      )}
    </div>
  );
}

/**
 * Маленькая плитка главной: тихая подпись со значком, крупное число, под ним
 * пояснение. Без плашек и свечения — яркое только у плитки статуса.
 */
function Tile({
  to,
  label,
  value,
  note,
  link,
  hot,
  icon,
  reserveTopRight = false,
  className = '',
  children,
}: {
  to: string;
  label: string;
  value: string;
  note?: string;
  link?: string;
  hot?: boolean;
  icon: ReactNode;
  reserveTopRight?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const [lead, rest] = splitLead(value);
  return (
    <Link
      to={to}
      className={`bento-card-hover group flex h-full min-h-[148px] min-w-0 flex-col gap-1 [container-type:inline-size] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/60 ${className} ${
        hot ? '!border-warning-500/40' : ''
      }`}
    >
      <span
        className={`mb-3 flex min-w-0 items-center text-[13px] font-medium ${reserveTopRight ? 'gap-1.5 pr-[26px]' : 'gap-2'} ${hot ? 'text-warning-400' : 'text-dark-300'}`}
      >
        <span aria-hidden="true" className="flex shrink-0 [&>svg]:h-4 [&>svg]:w-4">
          {icon}
        </span>
        <span className="min-w-0 break-words leading-snug">{label}</span>
        {!reserveTopRight && (
          <ChevronRightIcon className="hidden h-3.5 w-3.5 shrink-0 opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:opacity-100 lg:inline-block" />
        )}
      </span>
      <span className="mt-auto leading-tight text-dark-50 [overflow-wrap:anywhere]">
        <span className="text-[min(2.125rem,25cqi)] font-bold tracking-[-0.04em] tabular-nums">
          {lead}
        </span>
        {rest && (
          <span className="ml-1 inline-block text-[15px] font-medium leading-tight text-dark-300">
            {rest.trim()}
          </span>
        )}
      </span>
      {note && (
        <span className="mt-1 break-words text-[13px] leading-snug text-dark-300">{note}</span>
      )}
      {link && (
        <span className="break-words pt-2 text-[14px] font-semibold leading-snug text-accent-400">
          {link}
        </span>
      )}
      {children}
    </Link>
  );
}

function HomeSkeleton() {
  return (
    <SkeletonGroup className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      <div className="bento-card col-span-2 lg:col-span-4">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="mt-4 h-10 w-40" />
        <Skeleton className="mt-3 h-4 w-56" />
        <Skeleton className="mt-5 h-12 w-full rounded-2xl lg:w-56" />
      </div>
      <Skeleton variant="card" count={4} className="h-[128px]" />
    </SkeletonGroup>
  );
}

export default HomeOverview;
