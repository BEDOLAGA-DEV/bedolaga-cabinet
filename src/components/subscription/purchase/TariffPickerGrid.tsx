import { periodLabel } from '@/utils/periodLabel';
import { tariffTrafficLabel } from '../../../utils/tariffTrafficLabel';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BEST_VALUE_BORDER, BestValueBadge } from '../BestValueBadge';
import { useNavigate } from 'react-router';
import { useCurrency } from '../../../hooks/useCurrency';
import { usePromoDiscount } from '../../../hooks/usePromoDiscount';
import { dailyPriceQuote } from './dailyPrice';
import { cheapestPerMonth } from './cheapestPerMonth';
import { CheckIcon, StarIcon } from '@/components/icons';
import type { Tariff, Subscription, PurchaseOptions } from '../../../types';
import { tariffAction, type TariffActionKind } from './tariffAction';

/** Подпись кнопки для действий, которые ведут в один и тот же сценарий выбора. */
const TARIFF_ACTION_LABEL: Record<Exclude<TariffActionKind, 'current-daily' | 'switch'>, string> = {
  extend: 'subscription.extend',
  moveToTariff: 'subscription.cta.moveToTariff',
  chooseCopy: 'subscription.copies.choose',
  purchase: 'subscription.purchase',
};

// ──────────────────────────────────────────────────────────────────
// TariffPickerGrid — обычная витрина тарифов.
//
// Список строк вместо сетки карточек: тариф выбирается нажатием на строку
// (радиогруппа), у выбранной раскрываются описание и цены по срокам, а
// действие одно — кнопка под списком. Что она делает (продлить / сменить /
// купить), решает общая tariffAction(), как и раньше: меняется только подача.
// Посуточные тарифы — отдельной группой внизу, у них другая модель оплаты.
// ──────────────────────────────────────────────────────────────────

export interface TariffPickerGridProps {
  tariffs: Tariff[];
  subscription: Subscription | null;
  purchaseOptions: PurchaseOptions | undefined;
  isTariffsMode: boolean;
  isMultiTariff: boolean;
  subscriptionId?: number;
  switchSelection?: boolean;
  onSelectTariff: (tariff: Tariff) => void;
  onSwitchTariff: (tariffId: number) => void;
  /** Тариф уже есть: спросить, продлить имеющуюся подписку или купить ещё одну. */
  onChooseCopy?: (tariff: Tariff) => void;
}

export function TariffPickerGrid({
  tariffs,
  subscription,
  purchaseOptions,
  isTariffsMode,
  isMultiTariff,
  subscriptionId,
  switchSelection = false,
  onSelectTariff,
  onSwitchTariff,
  onChooseCopy = onSelectTariff,
}: TariffPickerGridProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { formatAmount, currencySymbol } = useCurrency();
  const { applyPromoDiscount } = usePromoDiscount();

  const copiesEnabled = Boolean(
    purchaseOptions &&
      'tariff_copies_enabled' in purchaseOptions &&
      purchaseOptions.tariff_copies_enabled,
  );

  const formatPrice = (kopeks: number) =>
    kopeks === 0
      ? t('subscription.free', 'Бесплатно')
      : `${formatAmount(kopeks / 100)} ${currencySymbol}`;

  const isCurrent = (tariff: Tariff) => tariff.is_current || tariff.id === subscription?.tariff_id;

  const visible = tariffs
    .filter((tariff) => {
      if (isMultiTariff && tariff.is_purchased && !copiesEnabled) return false;
      if (subscription?.is_trial && tariff.name.toLowerCase().includes('trial')) return false;
      return true;
    })
    .map((tariff) => ({
      tariff,
      daily: dailyPriceQuote(tariff, applyPromoDiscount),
      action: tariffAction({
        tariff,
        subscription,
        purchaseOptions,
        isTariffsMode,
        isMultiTariff,
        subscriptionId,
      }),
    }));

  // Текущий — первым; посуточные — отдельной группой в конце.
  const byCurrent = (a: (typeof visible)[number], b: (typeof visible)[number]) =>
    Number(isCurrent(b.tariff)) - Number(isCurrent(a.tariff));
  const periodic = visible.filter((v) => !v.daily).sort(byCurrent);
  const daily = visible.filter((v) => v.daily).sort(byCurrent);
  const selectable = [...periodic, ...daily].filter((v) => v.action !== 'current-daily');

  const [chosenId, setChosenId] = useState<number | null>(null);
  const chosen =
    selectable.find((v) => v.tariff.id === chosenId) ??
    selectable.find((v) => v.tariff.is_highlighted && !isCurrent(v.tariff)) ??
    selectable[0];

  const promoGroup = tariffs.find((tariff) => tariff.promo_group_name)?.promo_group_name;

  const discountChip = (percent: number | null | undefined) =>
    percent != null && percent > 0 ? (
      <span className="inline-flex min-h-5 items-center rounded-full bg-success-500/15 px-1.5 py-0.5 text-[11px] leading-tight font-medium text-success-400">
        −{percent}%
      </span>
    ) : null;

  /** Главная цена строки: за сутки или «от» — самая низкая за месяц. */
  const headlinePrice = (tariff: Tariff, quote: (typeof visible)[number]['daily']) => {
    if (quote) {
      return {
        main: formatPrice(quote.price),
        was: quote.original && quote.original > quote.price ? formatPrice(quote.original) : null,
        unit: t('subscription.tariff.perDay'),
        from: false,
      };
    }
    const perMonth = cheapestPerMonth(tariff.periods, applyPromoDiscount);
    if (perMonth) {
      return {
        main: formatPrice(perMonth.price),
        was: perMonth.original ? formatPrice(perMonth.original) : null,
        unit: t('subscription.perMonth'),
        from: tariff.periods.length > 1,
      };
    }
    return { main: t('subscription.tariff.flexiblePayment'), was: null, unit: null, from: false };
  };

  const renderRow = ({ tariff, daily: quote, action }: (typeof visible)[number]) => {
    const current = isCurrent(tariff);
    const disabled = action === 'current-daily';
    const selected = !disabled && chosen?.tariff.id === tariff.id;
    const price = headlinePrice(tariff, quote);
    const devices =
      tariff.device_limit === 0 ? '∞' : t('subscription.devices', { count: tariff.device_limit });
    const reset =
      tariff.traffic_reset_mode && tariff.traffic_reset_mode !== 'NO_RESET'
        ? t(`subscription.trafficReset.${tariff.traffic_reset_mode}`)
        : null;

    return (
      <div
        key={tariff.id}
        role="radio"
        aria-checked={selected}
        aria-disabled={disabled || undefined}
        aria-label={tariff.name}
        tabIndex={disabled ? -1 : selected || (!chosen && !disabled) ? 0 : -1}
        onClick={() => !disabled && setChosenId(tariff.id)}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            setChosenId(tariff.id);
          }
        }}
        className={`bc-tariff-row ${selected ? 'is-on' : ''} ${
          tariff.is_highlighted && !current ? 'is-best' : ''
        } ${disabled ? 'cursor-default opacity-70' : 'cursor-pointer'}`}
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span
            className="bc-radio"
            aria-hidden="true"
            style={
              tariff.is_highlighted && !current && !selected
                ? { borderColor: BEST_VALUE_BORDER }
                : undefined
            }
          />
          <div className="min-w-0 flex-1 basis-[7.5em]">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="min-w-0 break-words text-base font-semibold leading-snug text-dark-50">
                {tariff.name}
              </span>
              {action === 'chooseCopy' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-success-500/15 px-2 py-0.5 text-[11px] font-medium text-success-400">
                  <CheckIcon className="h-3 w-3" />
                  {t('subscription.copies.owned')}
                </span>
              ) : (
                current && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent-500/15 px-2 py-0.5 text-[11px] font-medium text-accent-300">
                    <CheckIcon className="h-3 w-3" />
                    {t('subscription.currentTariff')}
                  </span>
                )
              )}
              {tariff.is_highlighted && !current && <BestValueBadge />}
            </div>
            <div className="mt-0.5 flex flex-wrap gap-x-1.5 text-sm text-dark-400">
              <span>{tariffTrafficLabel(tariff.traffic_limit_gb, t)},</span>
              <span>{devices}</span>
            </div>
          </div>
          <div className="ml-auto min-w-0 max-w-full text-right">
            {(price.from || price.was) && (
              <div className="flex flex-wrap justify-end gap-x-1.5 gap-y-0.5 text-xs leading-tight text-dark-400">
                {price.from && <span>{t('subscription.from')}</span>}
                {price.was && <span className="line-through">{price.was}</span>}
              </div>
            )}
            <div className="flex flex-wrap items-baseline justify-end gap-x-1 text-lg font-semibold leading-tight tabular-nums text-dark-50">
              <span>{price.main}</span>
              {price.unit && (
                <span className="text-sm font-normal text-dark-400">{price.unit}</span>
              )}
            </div>
          </div>
        </div>

        {selected && (
          <div className="bc-tariff-more">
            {tariff.description && (
              <p className="whitespace-pre-line text-sm text-dark-300">{tariff.description}</p>
            )}
            {reset && <p className="mt-1 text-xs text-dark-500">{reset}</p>}
            {!quote && tariff.periods.length > 1 && (
              <div className="bc-period-preview-grid mt-3 gap-2">
                {tariff.periods.map((period) => {
                  const promo = applyPromoDiscount(
                    period.price_kopeks || 0,
                    period.original_price_kopeks,
                  );
                  return (
                    <div
                      key={period.days}
                      className="min-w-0 overflow-hidden rounded-2xl bg-white/[0.04] px-[12px] py-[8px]"
                    >
                      <div className="break-words text-xs leading-snug text-dark-400">
                        {periodLabel(t, period)}
                      </div>
                      <div className="mt-0.5 break-words text-sm font-medium leading-snug tabular-nums text-dark-100">
                        {formatPrice(promo.price)}
                      </div>
                      <div className="mt-1 flex min-h-5 flex-wrap items-center">
                        {discountChip(promo.percent)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {quote && discountChip(quote.percent)}
          </div>
        )}
      </div>
    );
  };

  const cta = chosen && (
    <button
      type="button"
      onClick={() =>
        chosen.action === 'switch'
          ? onSwitchTariff(chosen.tariff.id)
          : chosen.action === 'chooseCopy'
            ? onChooseCopy(chosen.tariff)
            : onSelectTariff(chosen.tariff)
      }
      className="btn-primary mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-full px-5 py-2.5 text-center text-base font-semibold leading-snug"
      aria-label={
        switchSelection && chosen.action === 'switch'
          ? `${chosen.tariff.name}: ${t('subscription.switchTariff.choose')}`
          : undefined
      }
    >
      {chosen.action === 'switch'
        ? switchSelection
          ? t('subscription.switchTariff.choose')
          : t('subscription.switchTariff.switchTo', { name: chosen.tariff.name })
        : t(TARIFF_ACTION_LABEL[chosen.action as keyof typeof TARIFF_ACTION_LABEL])}
    </button>
  );

  return (
    <>
      {promoGroup && (
        <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-dark-100"
            style={{ background: 'var(--bc-chip)' }}
          >
            <StarIcon filled className="h-3.5 w-3.5 text-accent-400" />
            {t('subscription.promoGroup.yourGroup', { name: promoGroup })}
          </span>
          <span className="text-xs text-dark-500">
            {t('subscription.promoGroup.personalDiscountsApplied')}
          </span>
        </div>
      )}

      {isMultiTariff &&
        !copiesEnabled &&
        purchaseOptions &&
        'all_tariffs_purchased' in purchaseOptions &&
        purchaseOptions.all_tariffs_purchased && (
          <div className="py-6 text-center">
            <h3 className="mb-1 text-lg font-semibold text-dark-50">
              {t('subscription.allTariffsPurchased', 'Все тарифы подключены')}
            </h3>
            <p className="mb-4 text-sm text-dark-400">
              {t(
                'subscription.allTariffsPurchasedDesc',
                'Вы уже приобрели все доступные тарифы. Продлить подписку можно на странице тарифа.',
              )}
            </p>
            <button
              onClick={() => navigate('/subscriptions')}
              className="btn-secondary px-6 py-2.5 text-sm"
            >
              {t('subscription.backToList', 'Мои подписки')}
            </button>
          </div>
        )}
      {visible.length > 0 && (
        <div role="radiogroup" aria-label={t('subscription.tariffs', 'Тарифы')}>
          {periodic.length > 0 && <div className="bc-tariff-list">{periodic.map(renderRow)}</div>}
          {daily.length > 0 && (
            <>
              {periodic.length > 0 && (
                <div className="mb-2 mt-5 text-xs font-medium uppercase tracking-wide text-dark-500">
                  {t('subscription.tariff.dailyGroup', 'Посуточно')}
                </div>
              )}
              <div className="bc-tariff-list">{daily.map(renderRow)}</div>
            </>
          )}
          {cta}
        </div>
      )}
    </>
  );
}
