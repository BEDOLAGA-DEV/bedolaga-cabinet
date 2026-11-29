import type { Subscription } from '@/types';
import { canOpenTariffSwitch, needsTariff, tariffSelectionPath } from '@/utils/legacySubscription';

/**
 * Кнопки продления и смены тарифа на странице подписки. Правила те же, что
 * были в PurchaseCTAButton, — вынесены сюда, чтобы плитка статуса рисовала
 * готовое решение, а каждое состояние проверялось тестом без рендера.
 */
export interface SubscriptionLinkAction {
  /** Ключ перевода подписи. */
  label: string;
  to: string;
}

export interface SubscriptionActions {
  renew: SubscriptionLinkAction | null;
  switchTariff: SubscriptionLinkAction | null;
}

export function subscriptionActions(
  sub: Subscription,
  opts: { isMultiTariff: boolean; isTariffsMode: boolean },
): SubscriptionActions {
  const isExpired = !sub.is_active && !sub.is_trial && !sub.is_limited;

  // Режим тарифов: продление выбранного периода и смена тарифа — рядом.
  // Суточный тариф продлевается сам, кнопки продления у него нет.
  if (opts.isTariffsMode && canOpenTariffSwitch(sub)) {
    return {
      renew: sub.is_daily
        ? null
        : { label: 'subscription.extend', to: `/subscriptions/${sub.id}/renew` },
      switchTariff: { label: 'subscription.switchTariff.title', to: tariffSelectionPath(sub.id) },
    };
  }

  if (opts.isMultiTariff && sub.is_daily && !isExpired) return { renew: null, switchTariff: null };

  // Старая подписка (куплена в классике, тарифа нет): продлить нельзя — ведём на витрину тарифов.
  if (needsTariff(sub)) {
    return {
      renew: { label: 'subscription.cta.moveToTariff', to: tariffSelectionPath(sub.id) },
      switchTariff: null,
    };
  }

  const label = isExpired
    ? 'subscription.getSubscription'
    : sub.is_trial
      ? 'subscription.trialUpgrade.title'
      : 'subscription.extend';
  const to = sub.is_trial
    ? '/subscription/purchase'
    : opts.isMultiTariff
      ? `/subscriptions/${sub.id}/renew`
      : '/subscription/purchase';

  return { renew: { label, to }, switchTariff: null };
}
