/**
 * Multi-tariff: the signed-in owner already has the purchased tariff live. With
 * `ask_tariff_choice` the backend answers 409 `tariff_choice_required` and lists
 * the owner's live subscriptions of that tariff; the activation is repeated with
 * the answer: add the days to one of them or activate a separate copy.
 *
 * Public landing paths are not wired here: without `ask_tariff_choice` the backend
 * keeps the old rule and adds the days to the latest live subscription.
 */
export interface TariffChoiceSubscription {
  id: number;
  end_date: string;
}

/** The owner's answer: a specific live subscription or a separate copy. */
export type AccountTariffChoiceAnswer = { target_subscription_id: number } | { as_copy: true };

/** Subscriptions from a 409 `tariff_choice_required`, or `null` for any other error. */
export function tariffChoiceFromError(error: unknown): TariffChoiceSubscription[] | null {
  const response = (
    error as {
      response?: { status?: number; data?: { detail?: unknown } };
    } | null
  )?.response;
  if (response?.status !== 409) return null;
  const body = response.data?.detail as
    | { code?: string; subscriptions?: TariffChoiceSubscription[] }
    | undefined;
  if (body?.code !== 'tariff_choice_required' || !Array.isArray(body.subscriptions)) {
    return null;
  }
  return body.subscriptions.filter(
    (subscription) =>
      Number.isInteger(subscription?.id) &&
      subscription.id > 0 &&
      typeof subscription.end_date === 'string',
  );
}
