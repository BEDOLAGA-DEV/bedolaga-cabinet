/**
 * Мультитариф: тариф подарка или покупки у человека уже есть. Бэкенд отвечает
 * 409 `tariff_choice_required`, и активацию повторяют с ответом: добавить дни к
 * имеющейся подписке или активировать отдельной подпиской (копией тарифа).
 *
 * Авторизованные пути (`/cabinet/gift/activate` и активация покупки владельцем
 * `/cabinet/landing/purchase/{token}/activate`) присылают список живых подписок
 * тарифа, и человек выбирает конкретную. Публичные пути лендинга список не
 * присылают (владение аккаунтом там не подтверждено): «добавить к имеющейся»
 * сервер направляет в подписку с самой поздней датой.
 */
export interface TariffChoiceSubscription {
  id: number;
  end_date: string;
}

/** Ответ на публичных страницах: без конкретной подписки. */
export type PublicTariffChoiceAnswer = { extend_existing: true } | { as_copy: true };

/** Ответ авторизованного пользователя: конкретная подписка или отдельная копия. */
export type AccountTariffChoiceAnswer = { target_subscription_id: number } | { as_copy: true };

/** Ответ на вопрос; без него бэкенд спрашивает, если клиент передал `ask_tariff_choice`. */
export type TariffChoiceAnswer = AccountTariffChoiceAnswer | PublicTariffChoiceAnswer;

/** Список подписок из 409 `tariff_choice_required` (пустой на публичных путях) или `null`. */
export function tariffChoiceFromError(error: unknown): TariffChoiceSubscription[] | null {
  const detail = (
    error as {
      response?: { status?: number; data?: { detail?: unknown } };
    } | null
  )?.response;
  if (detail?.status !== 409) return null;
  const body = detail.data?.detail as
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
