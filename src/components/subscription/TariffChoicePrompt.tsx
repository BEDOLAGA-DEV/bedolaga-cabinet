import { useTranslation } from 'react-i18next';
import { formatLiteDate } from '@/utils/liteDate';
import type {
  AccountTariffChoiceAnswer,
  PublicTariffChoiceAnswer,
  TariffChoiceSubscription,
} from '@/utils/tariffChoice';

type TariffChoicePromptProps = { busy?: boolean } & (
  | {
      /** Живые подписки тарифа (авторизованный путь): добавить дни к конкретной. */
      subscriptions: TariffChoiceSubscription[];
      onAnswer: (answer: AccountTariffChoiceAnswer) => void;
    }
  | {
      /** Публичные страницы: список не приходит, «добавить к имеющейся» решает сервер. */
      subscriptions?: undefined;
      onAnswer: (answer: PublicTariffChoiceAnswer) => void;
    }
);

/**
 * Тариф уже есть: добавить дни к имеющейся подписке или активировать отдельной
 * подпиской со своими устройствами, трафиком и ссылкой.
 */
export function TariffChoicePrompt(props: TariffChoicePromptProps) {
  const { t } = useTranslation();
  const { busy } = props;
  return (
    <div className="w-full max-w-sm space-y-2.5 text-center" role="group">
      <p className="text-sm text-dark-300">{t('subscription.copies.activationQuestion')}</p>
      {props.subscriptions === undefined ? (
        <button
          type="button"
          disabled={busy}
          className="bc-btn-glass inline-flex min-h-12 w-full items-center justify-center rounded-full px-5 py-2.5 text-center text-sm font-semibold leading-snug transition-colors disabled:opacity-50"
          onClick={() => props.onAnswer({ extend_existing: true })}
        >
          {t('subscription.copies.addToExisting')}
        </button>
      ) : (
        props.subscriptions.map((subscription) => (
          <button
            key={subscription.id}
            type="button"
            disabled={busy}
            className="bc-btn-glass inline-flex min-h-12 w-full items-center justify-center rounded-full px-5 py-2.5 text-center text-sm font-semibold leading-snug transition-colors disabled:opacity-50"
            onClick={() => props.onAnswer({ target_subscription_id: subscription.id })}
          >
            {t('subscription.copies.addToUntil', { date: formatLiteDate(subscription.end_date) })}
          </button>
        ))
      )}
      <button
        type="button"
        disabled={busy}
        className="bc-btn-main inline-flex min-h-12 w-full items-center justify-center rounded-full px-5 py-2.5 text-center text-sm font-semibold leading-snug transition-colors disabled:opacity-50"
        onClick={() => props.onAnswer({ as_copy: true })}
      >
        {t('subscription.copies.separate')}
      </button>
    </div>
  );
}
