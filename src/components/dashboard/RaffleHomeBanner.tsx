import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { rafflesApi } from '@/api/raffles';
import { resolveNewsMediaUrl } from '@/api/newsMedia';
import { ChevronRightIcon, TicketIcon, XIcon } from '@/components/icons';
import {
  formatDateTime,
  RAFFLE_BANNER_DISMISSED_LIMIT,
  RAFFLE_BANNER_DISMISSED_STORAGE,
  raffleBannerDismissKey,
} from '@/utils/raffle';
import { safeLocal } from '@/utils/safeStorage';

function readDismissed(): string[] {
  const value = safeLocal.getJson<unknown>(RAFFLE_BANNER_DISMISSED_STORAGE, []);
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

/**
 * Баннер ближайшего розыгрыша на главной (`GET /raffles/summary` → `banner`).
 * Закрывается крестиком до смены статуса розыгрыша: присвоение номеров покажет его снова.
 */
export default function RaffleHomeBanner() {
  const { t, i18n } = useTranslation();
  const [dismissed, setDismissed] = useState<string[]>(readDismissed);

  // Тот же ключ, что у флага навигации в useFeatureFlags: один запрос на оба места.
  const { data } = useQuery({
    queryKey: ['raffles-summary'],
    queryFn: rafflesApi.getSummary,
    staleTime: 60000,
    retry: false,
  });

  const banner = data?.enabled ? (data.banner ?? null) : null;
  if (!banner) return null;
  const key = raffleBannerDismissKey(banner.id, banner.status);
  if (dismissed.includes(key)) return null;

  const dismiss = () => {
    const next = [...dismissed.filter((k) => k !== key), key].slice(-RAFFLE_BANNER_DISMISSED_LIMIT);
    setDismissed(next);
    safeLocal.setJson(RAFFLE_BANNER_DISMISSED_STORAGE, next);
  };

  const drawAt = formatDateTime(banner.draw_at, i18n.language);
  const tickets = banner.my_tickets?.total ?? 0;
  const pending = banner.my_tickets?.pending_profile ?? 0;

  return (
    <div className="relative">
      <Link
        to={`/raffles/${banner.id}`}
        className="bc-offer group flex items-center gap-3.5 rounded-3xl p-4 pe-12 transition-colors sm:p-5 sm:pe-12"
        data-testid="raffle-home-banner"
      >
        {banner.banner_url ? (
          <img
            src={resolveNewsMediaUrl(banner.banner_url, true)}
            alt=""
            className="h-14 w-20 shrink-0 rounded-2xl object-cover sm:h-16 sm:w-24"
          />
        ) : (
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-accent-400"
            style={{ background: 'var(--bc-chip)' }}
          >
            <TicketIcon className="h-5 w-5" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h3 className="text-[16px] font-bold leading-snug tracking-[-0.01em] text-dark-50 [overflow-wrap:anywhere]">
            {banner.title}
          </h3>
          <p className="mt-0.5 text-sm leading-snug text-dark-400">
            {banner.status === 'frozen'
              ? t('raffle.banner.frozen', { date: drawAt })
              : t('raffle.banner.active', {
                  date: formatDateTime(banner.accrual_ends_at, i18n.language),
                  draw: drawAt,
                })}
          </p>
          <p className="mt-1 text-sm leading-snug text-dark-200 tabular-nums">
            {tickets > 0
              ? t('raffle.banner.tickets', { count: tickets })
              : banner.status === 'active'
                ? t('raffle.banner.noTickets')
                : t('raffle.banner.noTicketsFrozen')}
            {pending > 0 && (
              <span className="text-warning-400">
                {' · '}
                {t('raffle.pendingProfileCount', { count: pending })}
              </span>
            )}
          </p>
        </div>
        <span className="shrink-0 text-dark-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-dark-100">
          <ChevronRightIcon />
        </span>
      </Link>
      <button
        type="button"
        onClick={dismiss}
        aria-label={t('raffle.banner.dismiss')}
        className="absolute end-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-dark-400 transition-colors hover:bg-white/10 hover:text-dark-100"
      >
        <XIcon className="h-4 w-4" />
      </button>
    </div>
  );
}
